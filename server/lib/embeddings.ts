// Modified from databricks/app-templates rag-chat: batched, multilingual model.
import { embedMany } from 'ai';
import { modelServing } from './model-serving';

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const name = process.env.DATABRICKS_EMBEDDING_ENDPOINT || 'databricks-qwen3-embedding-0-6b';
  const serving = await modelServing();
  const { embeddings } = await embedMany({ model: serving.embedding(name), values: texts });
  return embeddings;
}
