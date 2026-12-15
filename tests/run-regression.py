"""T02: run the committed checks, fail closed; component scope is not full acceptance."""
import argparse
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
NODE = ('manifest', 'course-loader', 'shell', 'study-store', 'activity-store', 'attempt-store', 'private-backup', 'legacy-activity', 'pdf-panel', 'audio-panel', 'media-state', 'course-intake', 'private-assessment-intake', 'resources-video', 'course-transfer', 'question-bank', 'assessment-panel', 'course-import')
BROWSER = ('shell-browser', 'study-browser', 'pdf-browser', 'audio-browser', 'exit-browser', 'assessment-browser')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--components-only', action='store_true', help='Exclude frozen HTML and browser-over-HTTP acceptance; not full T02.')
    args = parser.parse_args()
    commands = [['node', f'tests/{name}.test.mjs'] for name in NODE]
    commands += [[sys.executable, f'tests/{name}.py'] for name in (*BROWSER, 'local-server')]
    if args.components_only:
        commands += [['node', 'tests/ml-migration.test.mjs', '--negative-only']]
    else:
        commands += [['node', 'tests/ml-baseline.mjs'], ['node', 'tests/ml-migration.test.mjs'], [sys.executable, 'tests/http-browser.py'], [sys.executable, 'tests/backup-browser.py'], [sys.executable, 'tests/media-resume-browser.py'], [sys.executable, 'tests/course-intake-browser.py'], [sys.executable, 'tests/private-assessment-browser.py'], [sys.executable, 'tests/resources-video-browser.py'], [sys.executable, 'tests/unified-review-browser.py']]
    failed = []
    for command in commands:
        print('=== ' + ' '.join(command), flush=True)
        try:
            if subprocess.run(command, cwd=ROOT, timeout=120).returncode:
                failed.append(' '.join(command))
        except (OSError, subprocess.TimeoutExpired) as error:
            print(error, file=sys.stderr); failed.append(' '.join(command))
    print(f'{len(commands)-len(failed)}/{len(commands)} suites passed; failures: {failed}')
    if args.components_only:
        print('Component scope only: frozen HTML, full ML migration and browser-over-HTTP acceptance NOT run.')
    return int(bool(failed))


if __name__ == '__main__':
    sys.exit(main())
