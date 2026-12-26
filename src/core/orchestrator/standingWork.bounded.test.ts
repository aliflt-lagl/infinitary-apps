import { expect, it } from "vitest";
import { seedTask } from "../tasks/seedTask";
import { rowDue } from "./standingWork";
import { fixture, HOUR, T0 } from "./standingWork.fixture";

/**
 * The rule, from the approved plan for "how can we treat that task as not progressing": no begun,
 * unfinished task stands still past its look time without being on a due row, itself or through
 * what it waits for. What it waits for is moving, and it with it, while that works or took a real
 * step within the last 2 hours.
 *
 * Bound: three tasks, each in one of six states, with every way for one to wait on a later one -
 * no wait, a blocking link, or a part of it. Naming the tasks in every state covers every loop-free
 * set of waits among three. Three tasks none of which is owed a look cannot break the rule, so they
 * are left out. The rule is read off each path of waits, never off the code's ends.
 */
const STATES = ["never started", "stopped", "working", "stepped", "looked at", "owed"] as const;
type State = (typeof STATES)[number];
const WAITS = ["none", "link", "part"] as const;
type Wait = (typeof WAITS)[number];
/** `[waiter, waited on]` for each pair. */
const PAIRS = [
  [0, 1],
  [0, 2],
  [1, 2],
] as const;

const NOW = 100 * HOUR;
const begun = (state: State) => state !== "never started" && state !== "stopped";
const moving = (state: State) => state === "working" || state === "stepped";

function worlds() {
  const all: { states: State[]; waits: Wait[] }[] = [];
  // A task is a part of one task only, so no world makes one a part of both others.
  for (const a of STATES)
    for (const b of STATES)
      for (const c of STATES)
        for (const first of WAITS)
          for (const second of WAITS)
            for (const third of WAITS)
              if ([a, b, c].includes("owed") && (second !== "part" || third !== "part"))
                all.push({ states: [a, b, c], waits: [first, second, third] });
  return all;
}

it("lists every standing task on a due row, itself or through what it waits for, for every three tasks", () => {
  const f = fixture();
  const all = worlds();
  const id = (world: number, task: number) => `w${world}-${task}`;
  f.db.transaction(() => {
    for (const [world, { states, waits }] of all.entries()) {
      for (const [task, state] of states.entries()) {
        const parent = PAIRS.findIndex(([, on], pair) => on === task && waits[pair] === "part");
        f.at(state === "owed" ? NOW - 3 * HOUR : NOW - 30 * HOUR);
        seedTask(f.tasks, {
          id: id(world, task),
          title: `Task ${task}`,
          status: begun(state) ? (state === "working" ? "running" : "idle") : "queued",
          ...(begun(state) ? {} : { startPolicy: "on-request" as const }),
          ...(parent < 0 ? {} : { parentId: id(world, PAIRS[parent]![0]) }),
        });
        if (state === "stopped") f.tasks.starts.declareCaptainStop(id(world, task), "firstmate");
        if (state === "stepped") {
          f.at(NOW - HOUR);
          f.worked(id(world, task), 30);
        }
        // Standing 30 hours, its look at 16 hours given, there and on whichever row its wait ended
        // on, and the next due at 32. It stands before an owed task's last step, so it is no look
        // at that one.
        if (states.includes("looked at"))
          f.inbox.noteInspection(id(world, task), T0 + NOW - 5 * HOUR);
      }
      f.at(NOW - 30 * HOUR);
      for (const [pair, [waiter, on]] of PAIRS.entries())
        if (waits[pair] === "link")
          f.tasks.graph.link(id(world, on), id(world, waiter), "blocks", "firstmate");
    }
  })();
  f.at(NOW);
  const due = new Set(
    f
      .read()
      .rows.filter((row) => rowDue(row, f.now(), (ref) => f.inbox.inspectionAt(ref)))
      .map((row) => row.id),
  );
  const missed: string[] = [];
  const unasked: string[] = [];
  for (const [world, { states, waits }] of all.entries()) {
    const next = (task: number) =>
      PAIRS.flatMap(([waiter, on], pair) =>
        waiter === task &&
        (waits[pair] === "link" || (waits[pair] === "part" && begun(states[on]!)))
          ? [on]
          : [],
      );
    const behind = (task: number): number[] => [task, ...next(task).flatMap(behind)];
    /** Whether each way out of the wait meets a due row before it ends, or work that moves. */
    const seen = (task: number): boolean => {
      const listed = due.has(id(world, task));
      const on = next(task).map((one) => moving(states[one]!) || seen(one));
      return listed || (on.length > 0 && on.every(Boolean));
    };
    for (const [task, state] of states.entries())
      if (state === "owed" && !seen(task))
        missed.push(`${states.join(", ")} / ${waits.join(", ")} / task ${task}`);
    // The other side: a row nobody's owed look leads to would be noise, or a second ask.
    const reached = new Set(
      states.flatMap((state, task) => (state === "owed" ? behind(task) : [])),
    );
    for (const task of [0, 1, 2])
      if (due.has(id(world, task)) && !reached.has(task))
        unasked.push(`${states.join(", ")} / ${waits.join(", ")} / task ${task}`);
  }
  expect(all).toHaveLength((6 ** 3 - 5 ** 3) * 24);
  expect({ missed: missed.slice(0, 5), unasked: unasked.slice(0, 5) }).toEqual({
    missed: [],
    unasked: [],
  });
}, 120_000);
