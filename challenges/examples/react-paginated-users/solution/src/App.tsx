import { useEffect, useState } from "react";

export interface User {
  id: number;
  name: string;
  email: string;
}

type Load =
  | { state: "loading" }
  | { state: "error" }
  | { state: "done"; users: User[]; totalPages: number };

export default function App() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [totalPages, setTotalPages] = useState(1);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs the request on Retry
  useEffect(() => {
    const controller = new AbortController();
    setLoad({ state: "loading" });
    fetch(`/api/users?page=${page}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { users: User[]; totalPages: number };
        setTotalPages(data.totalPages);
        setLoad({ state: "done", users: data.users, totalPages: data.totalPages });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setLoad({ state: "error" });
        return error;
      });
    return () => controller.abort();
  }, [page, attempt]);

  return (
    <main>
      <h1>Users</h1>
      {load.state === "loading" && <p>Loading…</p>}
      {load.state === "error" && (
        <p>
          Could not load users{" "}
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            Retry
          </button>
        </p>
      )}
      {load.state === "done" && (
        <ul>
          {load.users.map((u) => (
            <li key={u.id}>
              <span>{u.name}</span> <span>{u.email}</span>
            </li>
          ))}
        </ul>
      )}
      <nav>
        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {totalPages}
        </span>
        <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
          Next
        </button>
      </nav>
    </main>
  );
}
