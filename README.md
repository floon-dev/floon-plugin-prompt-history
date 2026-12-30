# Prompt History for floon

Long answers scroll your prompt far away. Prompt History lists the
prompts of the session you look at beside the terminal: choose one, and the
terminal goes to it, so you read the answer from its beginning.

- **It follows you:** look at another agent, and its prompts are listed.
- **In the order of the terminal,** the newest at the end. Each day is a line
  with how many prompts it has and what they cost. A click opens it as a box and
  closes the one before, with a time wherever you came back after an hour or
  more. A dot beside a closed day says that the agent is at a prompt in it. The
  newest day is open already. While you scroll, the day you are in
  stays at the top.
- **What each prompt cost** stands beside it. If you don't want that, turn it off
  in the plugin's settings.
- **More on the one you choose:** it opens in the list, with the whole prompt,
  the headings of the answer, the commits, the files, the tokens and how long
  the agent worked. Choose a heading to go to it in the terminal. The one before
  closes; to close it yourself, click it again.
- **Search:** find where you asked something. All words count, in any order.
- **A prompt you send** opens by itself, so you see what comes of it.
- **A right click** goes to the open prompt once more, or copies it to use again.

It works with Claude Code, Codex, OpenCode and Antigravity.

## Add it

In floon, open **Plugins › Discover** and choose Prompt History. Or in a
terminal:

```sh
floon plugin add prompt-history
```

It needs floon 0.6.3 or newer.

Then open the **▾** beside the tabs of a sidebar and choose **Prompts**. It
stays there. Drag its tab to have it in the other sidebar.

## From the command line

For you and your agents:

```sh
floon plugin run prompt-history list    # each prompt of the session, with what it took
```

It is in the menu of the agent's tab too, under **Plugins…**, and copies the text.

## Good to know

- **Costs are at the prices of the API,** as floon works them out from the list
  of [models.dev](https://models.dev), not what a subscription costs you. A short question late in a long session
  can cost more than a large change at its start: with every step, the agent
  reads all of the conversation again. That is what **reread** counts, apart from
  what was **new**.
- **Files are those the agent changed with its own tools.** What a command
  changed, such as `sed -i`, no agent writes down.
- **Old prompts may not be in the terminal.** After a restart, Claude Code shows
  only what came after its last summary of the conversation. An earlier prompt
  opens in the list and says **Not in the terminal**.
- **A long way** shows **Looking for your prompt…** in the terminal. **Stop** or
  Esc ends it.
- **A prompt sent while the agent still works** gets what is done from then on.
- **Antigravity does not write down how long an answer took,** so its times are
  short or missing.

## Rights

| It may | For |
|---|---|
| see your projects and terminals | which agent you look at |
| read what agents did | your prompts, times, tokens and files |
| read git | the commits agents made |

It changes nothing, and sends nothing anywhere.

## Change it

`main.ts` lists the parts. To show more of an open prompt, add a function to
`PARTS` in `details.ts`. `bun test` runs the tests.
