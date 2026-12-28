# Batch report

Written in the user's language. The structure:

One line first: how many incidencias, on which branch, how many merged and verified, not pushed.

| # | What the product does now | Branch | Verifier |
|---|---|---|---|
| #{id} | One line, in product terms | `fix/{id}-…` | APPROVED, round {n} |

**Not done** (only if any): `#{id}`, what is open and why (the verifier's surviving finding, or the
question it stopped on).

**Specified, not built** (only if any): `#{id}`, its dependencies.

**Before a release** (only if something applies): images or tools to publish, connectors to ship
first, identity-provider settings, new environment variables, a manual step on the servers.

**New incidencias** (recorded out of scope during the batch): `#{id}` and one line each.

**Still open, needs a decision or a specification**: one line each, with the requirement it is
recorded in. Security first.

**For you in Jiku**: which incidencias can move to Resuelto, which to close as already covered,
inconsistencies (in Desarrollo with no branch).

**MR texts**: the path of each incidencia's MR text in the working folder.

To push the batch (only if you want an MR from it to `dev`):

```bash
git push -u origin fixes/{…}
```
