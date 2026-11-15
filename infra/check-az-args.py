#!/usr/bin/env python3
# Checks that every az command in infra/*.sh uses only argument names that az itself lists for that command.
# It runs `az <command> --help` for each command it finds: that reads az's local help and makes no Azure
# call, so it needs no sign-in and changes nothing. Added after deploy.sh used `--name` where az wants
# `--server-name` (task P3-07), the same class of error as the earlier `--database-name`.
#
#   python3 infra/check-az-args.py      prints each command with OK or the unknown arguments; exits 1 on any
import glob
import os
import re
import subprocess
import sys

INFRA = os.path.dirname(os.path.abspath(__file__))
# Arguments every az command accepts (az's global arguments), so `--help` need not list them.
GLOBAL = {'--output', '--query', '--only-show-errors', '--debug', '--verbose', '--subscription', '--help'}


def commands(path):
    """Yields (line number, subcommand words, long flags) for each az call in a script."""
    lines = open(path).read().split('\n')
    i = 0
    while i < len(lines):
        start = i
        text = lines[i]
        while text.endswith('\\') and i + 1 < len(lines):  # join continuation lines
            i += 1
            text = text[:-1] + ' ' + lines[i]
        i += 1
        if text.lstrip().startswith('#'):
            continue
        for match in re.finditer(r'(?:^|[\s($`!])az\s+((?:[a-z][a-z0-9-]*\s+)*)(.*)', text):
            words = match.group(1).split()
            # The command ends at the first shell boundary after its arguments.
            rest = re.split(r'\)|;|\|\||&&|\||\bthen\b', match.group(2))[0]
            flags = sorted(set(re.findall(r'(?<![\w-])(--[a-z][a-z0-9-]*)', rest)))
            if words:
                yield start + 1, words, flags


help_cache = {}


def known_flags(words):
    key = ' '.join(words)
    if key not in help_cache:
        result = subprocess.run(['az', *words, '--help'], capture_output=True, text=True)
        help_cache[key] = None if result.returncode != 0 else set(re.findall(r'(--[a-z][a-z0-9-]*)', result.stdout))
    return help_cache[key]


problems = 0
for path in sorted(glob.glob(os.path.join(INFRA, '*.sh'))):
    for line, words, flags in commands(path):
        name = f'{os.path.basename(path)}:{line} az {" ".join(words)}'
        known = known_flags(words)
        if known is None:
            print(f'{name}: NOT A COMMAND (az {" ".join(words)} --help failed)')
            problems += 1
            continue
        unknown = [f for f in flags if f not in known and f not in GLOBAL]
        print(f'{name}: {"OK" if not unknown else "UNKNOWN " + " ".join(unknown)}')
        problems += bool(unknown)
print(f'{problems} problem(s)')
sys.exit(1 if problems else 0)
