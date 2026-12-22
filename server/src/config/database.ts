import mongoose from "mongoose";

export async function connectDatabase(uri: string): Promise<void> {
  if (!uri) throw new Error("MONGODB_URI is missing");
  await mongoose.connect(uri);
  console.log("MongoDB connected");
}
