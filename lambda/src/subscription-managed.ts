import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, UpdateCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ApiGatewayManagementApiClient, PostToConnectionCommand, DeleteConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { buildSchema, parse, validate, getOperationAST, execute } from 'graphql';
import { handler as snapshot } from './subscription';

const table = process.env.CONNECTION_TABLE!;
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const verifier = CognitoJwtVerifier.create({userPoolId: process.env.COGNITO_POOL_ID!, clientId: process.env.COGNITO_CLIENT_ID!, tokenUse: 'access'});
const schema = buildSchema(`
  enum Priority { LOW MEDIUM HIGH }
  type Task { id: ID! title: String! priority: Priority! completed: Boolean! }
  type TaskChange { action: String! id: ID! task: Task }
  type Query { tasks: [Task!]! task(id: ID!): Task }
  type Mutation { createTask(title:String!,priority:Priority!):Task! updateTask(id:ID!,title:String,priority:Priority,completed:Boolean):Task deleteTask(id:ID!):Boolean! }
  type Subscription { taskChanged: TaskChange! }
`);
const now = () => Math.floor(Date.now()/1000);
const ok = {statusCode:200, body:''};
const client = (endpoint:string) => new ApiGatewayManagementApiClient({endpoint});
const remove = (connectionId:string) => db.send(new DeleteCommand({TableName:table,Key:{connectionId}}));
async function close(endpoint:string, connectionId:string) {
  try { await client(endpoint).send(new DeleteConnectionCommand({ConnectionId:connectionId})); }
  catch (e:any) { if (e.name !== 'GoneException') throw e; }
  finally { await remove(connectionId); }
}
async function send(endpoint:string, connectionId:string, message:unknown) {
  try {
    await client(endpoint).send(new PostToConnectionCommand({ConnectionId:connectionId,Data:Buffer.from(JSON.stringify(message))}));
  } catch (e:any) {
    if (e.name === 'GoneException') { await remove(connectionId); return; }
    throw e;
  }
}
async function publish(change:any) {
  if (!change || !change.id || !change.action) throw new Error('Invalid change');
  let key: Record<string,any> | undefined;
  let sent=0;
  do {
    const page = await db.send(new ScanCommand({TableName:table,ExclusiveStartKey:key,FilterExpression:'attribute_exists(operationId) AND expiresAt > :now',ExpressionAttributeValues:{':now':now()}}));
    const items=page.Items ?? [];
    for(let i=0;i<items.length;i+=10) {
      await Promise.all(items.slice(i,i+10).map(async row => {
        const result=await execute({schema, document:parse(row.query), rootValue:{taskChanged:change}, variableValues:row.variables, operationName:row.operationName});
        await send(row.endpoint,row.connectionId,{id:row.operationId,type:'next',payload:result});
        sent++;
      }));
    }
    key=page.LastEvaluatedKey;
  } while(key);
  console.log('Task event delivered to subscriptions:',sent);
  return {sent};
}
export async function handler(event:any) {
  // These direct operations are invoked only by IAM-authorized callers, not WS clients.
  if (!event.requestContext) {
    if (event.operation==='publish') return publish(event.change);
    if (event.operation==='getChanges') return snapshot(event);
    throw new Error('Unsupported direct invocation');
  }
  const {routeKey,connectionId,domainName,stage}=event.requestContext;
  const endpoint=`https://${domainName}/${stage}`;
  if(routeKey==='$connect') {
    const headers=Object.fromEntries(Object.entries(event.headers ?? {}).map(([k,v])=>[k.toLowerCase(),String(v)]));
    if(headers.origin!==process.env.FRONTEND_ORIGIN || !headers['sec-websocket-protocol']?.split(',').map(v=>v.trim()).includes('graphql-transport-ws')) return {statusCode:403,body:'Forbidden'};
    await db.send(new PutCommand({TableName:table,Item:{connectionId,endpoint,expiresAt:now()+60}}));
    return {statusCode:200,headers:{'Sec-WebSocket-Protocol':'graphql-transport-ws'},body:''};
  }
  if(routeKey==='$disconnect') {await remove(connectionId);return ok;}
  const row=(await db.send(new GetCommand({TableName:table,Key:{connectionId},ConsistentRead:true}))).Item;
  if(!row || row.expiresAt<=now()) {await close(endpoint,connectionId);return ok;}
  let message:any;
  try { message=JSON.parse(event.body ?? '{}'); } catch {await close(endpoint,connectionId);return ok;}
  if(!message || typeof message!=='object') {await close(endpoint,connectionId);return ok;}
  if(message.type==='connection_init') {
    if(row.authenticated) {await close(endpoint,connectionId);return ok;}
    try {
      const token=message.payload?.Authorization ?? message.payload?.authorization;
      if(typeof token!=='string') throw new Error('Missing token');
      const claims=await verifier.verify(token.replace(/^Bearer\s+/i,''));
      if(!claims.scope.split(' ').includes('bitcot/tasks')) throw new Error('Invalid scope');
      await db.send(new UpdateCommand({TableName:table,Key:{connectionId},UpdateExpression:'SET authenticated = :yes, expiresAt = :exp',ConditionExpression:'attribute_exists(connectionId) AND attribute_not_exists(authenticated)',ExpressionAttributeValues:{':yes':true,':exp':Math.min(claims.exp,now()+7200)}}));
    } catch {await close(endpoint,connectionId);return ok;}
    await send(endpoint,connectionId,{type:'connection_ack'});return ok;
  }
  if(!row.authenticated) {await close(endpoint,connectionId);return ok;}
  if(message.type==='ping') {await send(endpoint,connectionId,{type:'pong',payload:message.payload});return ok;}
  if(message.type==='pong') return ok;
  if(message.type==='complete') {
    if(row.operationId===message.id) await db.send(new UpdateCommand({TableName:table,Key:{connectionId},UpdateExpression:'REMOVE operationId, #q, #v, #n',ExpressionAttributeNames:{'#q':'query','#v':'variables','#n':'operationName'}}));
    return ok;
  }
  if(message.type==='subscribe' && typeof message.id==='string' && message.id.length<=128) {
    if(row.operationId) {await send(endpoint,connectionId,{id:message.id,type:'error',payload:[{message:'One subscription per connection is supported'}]});return ok;}
    const {query,variables,operationName}=message.payload ?? {};
    try {
      if(typeof query!=='string'||query.length>8000||JSON.stringify(variables??{}).length>8000) throw new Error('Invalid query');
      const doc=parse(query);const op=getOperationAST(doc,operationName);
      if(op?.operation!=='subscription'||validate(schema,doc).length) throw new Error('Invalid subscription');
      const payload={query,variables:variables??{},operationName:operationName??null};
      await db.send(new UpdateCommand({TableName:table,Key:{connectionId},UpdateExpression:'SET operationId = :id, #q = :q, #v = :v, #n = :n',ExpressionAttributeNames:{'#q':'query','#v':'variables','#n':'operationName'},ConditionExpression:'attribute_exists(connectionId) AND attribute_not_exists(operationId)',ExpressionAttributeValues:{':id':message.id,':q':payload.query,':v':payload.variables,':n':payload.operationName}}));
      // No snapshot here: the HTTP query retrieves initial state. This socket receives subsequent events.
    } catch {await send(endpoint,connectionId,{id:message.id,type:'error',payload:[{message:'Invalid or unsupported subscription'}]});}
    return ok;
  }
  await close(endpoint,connectionId);return ok;
}
