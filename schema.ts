import { buildSchema } from 'graphql';
import type { Pool } from 'pg';
import { invokeLambda } from './lambda-client';
export const schema=buildSchema(`
  enum Priority { LOW MEDIUM HIGH }
  type Task { id: ID! title: String! priority: Priority! completed: Boolean! }
  type Query { tasks:[Task!]! task(id:ID!):Task }
  type Mutation { createTask(title:String!,priority:Priority!):Task! updateTask(id:ID!,title:String,priority:Priority,completed:Boolean):Task deleteTask(id:ID!):Boolean! }
  type TaskChange { action:String! id:ID! task:Task }
  type Subscription { taskChanged:TaskChange! }
`);
export async function initializeDatabase(pool:Pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS tasks (id UUID PRIMARY KEY,title VARCHAR(255) NOT NULL,priority VARCHAR(10) NOT NULL CHECK (priority IN ('LOW','MEDIUM','HIGH')),completed BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}
export function createResolvers(pool:Pool) {
  return {
    tasks:()=>invokeLambda(process.env.QUERY_FUNCTION!,{operation:'tasks'}),
    // Deliberately retain a direct ECS -> RDS query to demonstrate both paths.
    task:async({id}:{id:string})=>(await pool.query('SELECT id,title,priority,completed FROM tasks WHERE id=$1',[id])).rows[0]??null,
    createTask:(args:Record<string,unknown>)=>invokeLambda(process.env.MUTATION_FUNCTION!,{operation:'createTask',...args}),
    updateTask:(args:Record<string,unknown>)=>invokeLambda(process.env.MUTATION_FUNCTION!,{operation:'updateTask',...args}),
    deleteTask:(args:Record<string,unknown>)=>invokeLambda(process.env.MUTATION_FUNCTION!,{operation:'deleteTask',...args})
  };
}
