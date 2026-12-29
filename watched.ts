// Which agent the user looks at: the one in the terminal with the focus.
// Where that runs none, the one they looked at before stays, so that a look
// at a shell beside it does not empty the panel.

import { type AgentKind, type AgentState, type PaneId, type ProjectId, floon, panesOf } from "floon";

export interface Watched {
  project: ProjectId;
  /** The folder of the project, which files are told from. */
  root: string;
  pane: PaneId;
  agent: AgentKind;
  state: AgentState;
  /** None before its first prompt. */
  session?: string;
  /** When the session changed last, as far as floon knows. */
  updated: number;
}

export class Watcher {
  private last = new Map<ProjectId, PaneId>();

  /** The agent the user looks at in `project`, or did last. */
  async in(project: ProjectId): Promise<Watched | undefined> {
    const [{ workspace }, { panes: focus }] = await Promise.all([floon.now("workspace.changed"), floon.now("workspace.focus")]);
    const of = workspace.projects.find(({ id }) => id === project);
    if (!of) return undefined;
    const likely = [focus[project], this.last.get(project), ...panesOf(of).map(({ id }) => id)];
    for (const pane of likely) {
      const watched = pane && (await this.at(pane));
      if (!watched || watched.project !== project) continue;
      this.last.set(project, watched.pane);
      return watched;
    }
    return undefined;
  }

  /** The agent in `pane`, if one runs there. */
  async at(pane: PaneId): Promise<Watched | undefined> {
    const [{ workspace }, { activity }, { sessions }] = await Promise.all([
      floon.now("workspace.changed"),
      floon.now("workspace.activity"),
      floon.now("agent.sessions"),
    ]);
    const agent = activity.panes[pane]?.agent;
    const project = workspace.projects.find((project) => panesOf(project).some(({ id }) => id === pane));
    if (!agent || !project) return undefined;
    const session = sessions.projects[project.id]?.find(({ id, agent: kind }) => id === agent.session && kind === agent.kind);
    return {
      project: project.id,
      root: project.root,
      pane,
      agent: agent.kind,
      state: agent.state,
      session: session?.id,
      updated: session?.updated ?? 0,
    };
  }
}
