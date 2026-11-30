# How the id maps were made (provenance, not a build step)

The seven JSON files one folder up map draft ids to `subject|verb|view`. A draft id is the first 16 hex characters of the sha256 of its raw PNG, and a lane's pictures were
sitting in local `.scratch` folders whose names are the lane's own record (`<race>-<verb>-<view>` for the work clips, a job name for the figure moves, a set
folder for the clothing). The scripts hash those local files and join them to the index:

1. `hashall.py` hashes every PNG under the worktrees' `.scratch` folders into `h-all.json` (path to id).
2. `mkmaps.py` writes `work-clips-771.json` and `figure-moves-jobs.json`; `mkmaps2.py` writes four more; `mkmaps4.py` writes `figure-moves-contacts.json` (the 76 contact sheets of the figure-move jobs, tagged from the job name, and the shared stance frames; run it with `FM=<the lane's .scratch/figure-moves>`). There is no `mkmaps3.py`: the number was skipped, not lost.

They read a machine's local folders, so they cannot be re-run elsewhere; the JSON they wrote is the committed result and the rule in each file's `note` says
what was read. A picture found in folders that disagree on a field leaves that field unknown (a stance frame shared by two clips). Review the contact sheet of a
sample before adding a map; see docs/art/REUSE.md "Manager rules".
