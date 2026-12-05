require('dotenv').config();
const express=require('express');
const {graphql,parse,getOperationAST}=require('graphql');
const pool=require('./db');
const {schema,createResolvers,initializeDatabase}=require('./dist/schema');
const app=express();const PORT=process.env.PORT||3000;
app.disable('x-powered-by');app.use(express.json({limit:'100kb'}));
app.get('/',(req,res)=>res.send('Task Manager Backend is running!'));
app.get('/db-health',async(req,res)=>{try{await pool.query('SELECT 1');res.json({status:'success',message:'Database connected successfully'});}catch(e){console.error(e.message);res.status(503).json({status:'error',message:'Database connection failed'});}});
app.post(['/graphql','/graphql-jwt'],async(req,res)=>{
  try{
    const {query,variables,operationName}=req.body||{};
    if(typeof query!=='string'||query.length>10000)return res.status(400).json({errors:[{message:'Invalid GraphQL query'}]});
    let doc;try{doc=parse(query);}catch{return res.status(400).json({errors:[{message:'Invalid GraphQL syntax'}]});}
    if(getOperationAST(doc,operationName)?.operation==='subscription')return res.status(400).json({errors:[{message:'Use the WebSocket endpoint for subscriptions'}]});
    const result=await graphql({schema,source:query,rootValue:createResolvers(pool),variableValues:variables,operationName});
    if(result.errors){console.error(result.errors.map(e=>e.message));result.errors=result.errors.map(e=>({message:e.originalError?'Operation failed':e.message}));}
    res.json(result);
  }catch(e){console.error(e.message);res.status(500).json({errors:[{message:'Internal server error'}]});}
});
(async()=>{try{await initializeDatabase(pool);console.log('Database initialized successfully');app.listen(PORT,'0.0.0.0',()=>console.log(`GraphQL server running on port ${PORT}`));}catch(e){console.error('Startup failed:',e.message);process.exit(1);}})();
