"""Prints a JSON list of the syntax errors in the given Python files: {file, line, text}."""

import json
import sys

errors = []
for path in sys.argv[1:]:
    try:
        with open(path, encoding="utf-8") as source:
            compile(source.read(), path, "exec", dont_inherit=True)
    except SyntaxError as error:
        errors.append({"file": path, "line": error.lineno, "text": f"SyntaxError: {error.msg}"})
print(json.dumps(errors))
