"""Run from Charcha's root with the Modal CLI authenticated. No bot or API keys needed locally."""
import json
import os
from pathlib import Path
import re
import sys
import time
import modal


def sync():
    data = Path(os.environ.get('FLOW_DATA_DIR','data/flow'))
    output = Path(os.environ.get('FLOW_OUT_DIR','out/flow')).resolve()
    jobs = data / 'jobs'
    jobs.mkdir(exist_ok=True,parents=True)
    ledger = data / 'ratings.jsonl'
    ratings = [
        json.loads(line)
        for line in ledger.read_text('utf8').splitlines()
        if line.strip()
    ] if ledger.exists() else []
    ratings = [row for row in ratings if row.get('source') == 'human']
    known = {row['reelId'] for row in ratings if row.get('source') == 'human'}
    queue = data / 'shortlist.json'
    ids = list(json.loads(queue.read_text('utf8'))['items']) if queue.exists() else []
    app = 'winniee-charcha-cloud'
    result = modal.Function.from_name(app,'sync_reviews').remote(ratings,ids)
    volume = modal.Volume.from_name('winniee-charcha-data')
    for record in result['jobs']:
        key = record['id']
        if not re.fullmatch(r'cloud-[0-9-]+',key):
            continue
        dest = output / key / 'reel.mp4'
        dest.parent.mkdir(exist_ok=True,parents=True)
        if not dest.exists():
            tmp = dest.with_suffix('.tmp')
            with tmp.open('wb') as f:
                for chunk in volume.read_file(f'{key}.mp4'):
                    f.write(chunk)
            tmp.replace(dest)
        path = jobs / f'{key}.json'
        job = json.loads(path.read_text('utf8')) if path.exists() else {}
        script = {'title':record.get('title'), 'caption':record.get('caption'), 'scenes':[],
                  'jewellery':{'id':record.get('productId'),'name':record.get('productName')}}
        job.update(record,kind='faceless',canon=False,script=script,reelPath=str(dest),outDir=str(dest.parent))
        path.write_text(json.dumps(job,indent=2),'utf8')
    with ledger.open('a',encoding='utf8') as file:
        for row in result['ratings']:
            if row.get('source') == 'human' and row['reelId'] not in known:
                file.write(json.dumps(row)+'\n')
                known.add(row['reelId'])
    print(f"Synced {len(result['jobs'])} cloud drafts. {len(known)} distinct human ratings.")
    if '--connect-bot' in sys.argv:
        status = modal.Function.from_name(app, 'preflight').remote()
        print(f"Preflight: {json.dumps(status, sort_keys=True)}")
        if status['telegramConfigured']:
            url = modal.Function.from_name(app, 'telegram_webhook').get_web_url()
            modal.Function.from_name(app, 'connect_bot').remote(url)
            print('Telegram webhook connected.')
        else:
            print('Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to the existing Modal secret, then rerun this command.')
        if not status['zeroSpendConfirmed'] or not status['unbilledGeminiConfirmed']:
            print('Daily drafting remains paused. Confirm the existing Gemini project has no billing account and set both zero-spend flags in the Modal secret.')
        if not status['shortlistCount']:
            print('Daily drafting remains paused. Add approved product IDs with /shortlist before /resume.')
        if not status['pexelsConfigured']:
            print('No Pexels key detected; story scenes will use catalogue crops, not moving stock footage.')


def main():
    watch = '--watch' in sys.argv
    while True:
        try:
            sync()
        except Exception as error:
            print(f'Cloud sync paused: {type(error).__name__}. Check Modal login and retry.', flush=True)
            if not watch:
                raise
        if not watch:
            return
        time.sleep(900)


if __name__ == '__main__':
    main()
