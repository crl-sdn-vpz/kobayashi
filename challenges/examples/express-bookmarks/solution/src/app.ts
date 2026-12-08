import express from "express";

export interface Bookmark {
  id: number;
  url: string;
  title: string;
  tags: string[];
}

export const app = express();
app.use(express.json());

const bookmarks = new Map<number, Bookmark>();
let nextId = 1;

app.post("/bookmarks", (req, res) => {
  const { url, title, tags = [] } = req.body ?? {};
  if (typeof url !== "string" || !/^https?:\/\//.test(url)) {
    res.status(400).json({ error: "url must start with http:// or https://" });
    return;
  }
  if (typeof title !== "string" || title.trim() === "") {
    res.status(400).json({ error: "title is required" });
    return;
  }
  const bookmark: Bookmark = { id: nextId++, url, title, tags: Array.isArray(tags) ? tags : [] };
  bookmarks.set(bookmark.id, bookmark);
  res.status(201).json(bookmark);
});

app.get("/bookmarks", (req, res) => {
  const tag = typeof req.query.tag === "string" ? req.query.tag : null;
  const all = [...bookmarks.values()];
  res.json(tag ? all.filter((b) => b.tags.includes(tag)) : all);
});

app.get("/bookmarks/:id", (req, res) => {
  const bookmark = bookmarks.get(Number(req.params.id));
  if (!bookmark) {
    res.status(404).json({ error: "no such bookmark" });
    return;
  }
  res.json(bookmark);
});

app.delete("/bookmarks/:id", (req, res) => {
  if (!bookmarks.delete(Number(req.params.id))) {
    res.status(404).json({ error: "no such bookmark" });
    return;
  }
  res.status(204).end();
});
