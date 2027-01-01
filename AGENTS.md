# Rules for every change

For people and for coding agents. Every change follows these 25 principles. What the check can measure, it enforces. The rest is read against the diff before each commit.

## Before writing

1. **Smallest change.** Prefer deleting. The best change removes code.
2. **Clear first, then build.** Take out what the change makes useless before adding anything.
3. **Data first.** Choose the types and what is stored, then the logic.
4. **As if from day one.** Shape the code as if this wish had always been there. Don't bolt it on.
5. **Go to the target.** In a rewrite, no temporary bridges.
6. **The person first.** Choose what feels right to use over what is easy to write.
7. **Compare.** When the design is open, draw two or three before choosing.
8. **Doubt the premise.** When two fixes with the same idea fail, test the idea itself.
9. **Build the tool.** For repeated work, write the script that does or proves it.

## While writing

10. **Few layers.** No wrapper with one user. Little that changes over time.
11. **Model it.** A table or a type instead of scattered conditions.
12. **Guard the edges.** Check what comes from disk, network and other apps. Trust our own types.
13. **Wrong states can't be written.** Let the types rule them out.
14. **Twice is the same as once.** An action that runs again after a stop ends in the same place.
15. **No old and new together.** Move every caller and delete the old way in one go.
16. **Don't share what can be separate.** Put things in line only when they must share.
17. **Fix the cause.** Find the first place it went wrong, not the place it shows.

## Before saying it's done

18. **Prove it.** Use the real app and look at the result. "It compiles" proves nothing.
19. **Small steps.** One purpose per commit, each one checked.
20. **Test what people see.** A test breaks when the behaviour breaks, not when the code moves.
21. **Explain the number.** Know what a measurement measured before trusting it.

## Working together

22. **Keep the overview.** Hand bulky reading to a helper, keep the conclusions.
23. **Don't wait.** Go on with what can be undone, and show it. Ask before what can't.
24. **Turn lessons into checks.** A mistake made twice becomes a test or a rule in `tools/check.ts`.

## When the interface changes

25. **Components first.** Take the first step that is enough:
    1. Use a component of [DESIGN.md](DESIGN.md) as it is.
    2. Give it a variant. A different purpose is not a variant.
    3. Put existing components together.
    4. Make a new one, and say in the commit why the first three were not enough.

    The Storybook shows them all: `npm run storybook`. Use it for every change that a person can see, without being asked:
    1. **Before:** look at the components the change could use, and at the parts nearest to it.
    2. **After:** give each new part or state a story, and look at it beside those, in light and dark.
    3. **In the answer:** say what was compared, and what still differs.

## Read the diff with these questions

- Is there a wrapper, option or file that only one place uses?
- Is a number, name or rule written in two places?
- Did something become useless and stay?
- Would each new test fail if a person saw it broken?

Project rules, such as who may touch the disk: [CONTRIBUTING.md](CONTRIBUTING.md). Where things are: [MAP.md](MAP.md).
