import express from "express";

export interface Bookmark {
  id: number;
  url: string;
  title: string;
  tags: string[];
}

export const app = express();
app.use(express.json());
