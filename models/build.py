"""Makes src/game/cast.bin. Needs Blender's Python module: pip install bpy==5.3.1, then `python models/build.py`."""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guards
import kit
import ninja
import samurai

start = time.time()
figures = [samurai.head(), samurai.body(), samurai.hand(), ninja.runner(), *map(guards.guard, range(4))]
for figure in figures:
    figure.light()
    print(f'{figure.name}: {time.time() - start:.1f} s')
kit.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'game', 'cast.bin'), figures, {})
