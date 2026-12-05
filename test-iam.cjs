// Uses temporary process credentials. Never prints them or writes them to disk.
const {SignatureV4}=require('@smithy/signature-v4');
const {HttpRequest}=require('@smithy/protocol-http');
const {Sha256}=require('@aws-crypto/sha256-js');
const url=new URL(process.env.BITCOT_HTTP_URL);
const signer=new SignatureV4({service:'execute-api',region:'ap-southeast-2',sha256:Sha256,credentials:{accessKeyId:process.env.AWS_ACCESS_KEY_ID,secretAccessKey:process.env.AWS_SECRET_ACCESS_KEY,sessionToken:process.env.AWS_SESSION_TOKEN}});
async function gql(query,variables={}){
 const body=JSON.stringify({query,variables});
 const req=await signer.sign(new HttpRequest({protocol:url.protocol,hostname:url.hostname,path:url.pathname,method:'POST',headers:{host:url.host,'content-type':'application/json'},body}));
 const res=await fetch(url,{method:'POST',headers:req.headers,body,signal:AbortSignal.timeout(35000)});
 const result=await res.json();
 if(!res.ok||result.errors)throw Error(JSON.stringify({status:res.status,result}));
 return result.data;
}
(async()=>{
 let id;
 try{
  const a=await gql('{tasks{id title}}');if(!Array.isArray(a.tasks))throw Error('List failed');
  const b=await gql('mutation($title:String!){createTask(title:$title,priority:HIGH){id title completed}}',{title:'Automation smoke test '+Date.now()});id=b.createTask.id;
  const c=await gql('query($id:ID!){task(id:$id){id completed}}',{id});if(c.task?.id!==id)throw Error('Direct ECS read failed');
  const d=await gql('mutation($id:ID!){updateTask(id:$id,completed:true){id completed}}',{id});if(!d.updateTask?.completed)throw Error('Update failed');
  const e=await gql('mutation($id:ID!){deleteTask(id:$id)}',{id});if(e.deleteTask!==true)throw Error('Delete failed');
  const f=await gql('query($id:ID!){task(id:$id){id}}',{id});if(f.task!==null)throw Error('Delete verification failed');
  id=undefined;console.log('PASS: IAM GraphQL list, Lambda create/update/delete, direct ECS read, deletion verification.');
 }finally{if(id){try{await gql('mutation($id:ID!){deleteTask(id:$id)}',{id});}catch(e){console.error('Cleanup failed for smoke-test ID:',id);}}}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
