import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
const client=new LambdaClient({region:process.env.AWS_REGION||'ap-southeast-2'});
export async function invokeLambda(functionName:string,payload:Record<string,unknown>) {
  if(!functionName) throw new Error('Missing Lambda function name');
  const response=await client.send(new InvokeCommand({FunctionName:functionName,InvocationType:'RequestResponse',Payload:Buffer.from(JSON.stringify(payload))}));
  if(response.FunctionError||!response.Payload) {console.error('Lambda operation failed:',functionName);throw new Error('Backend operation failed');}
  return JSON.parse(Buffer.from(response.Payload).toString('utf8'));
}
