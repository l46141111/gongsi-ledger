# Written by the Claude Science plugin.
# Code that Claude runs can save files in results/, and an export copies
# them to analysis/<name>/outputs/. pytest would run a test file found in
# either as you, outside the sandbox, so this file makes pytest skip them
# when it runs from here. Your own tests there are skipped too. To remove
# this file for good, set CS_TEST_STOP=off where you start Claude Code,
# then delete it.
import os

collect_ignore = ["results", "Results", "RESULTS"]
_top = os.path.dirname(os.path.abspath(__file__)).replace("[", "[[]")
collect_ignore_glob = [
    os.path.join(_top, folder, "*", "outputs")
    for folder in ("analysis", "Analysis", "ANALYSIS")
]
