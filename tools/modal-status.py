"""Read only: inspect the first reservation on each side of the UTC reset."""
from datetime import datetime, timezone, timedelta
import re
import modal


def status(store, day, lookup):
    ticket = store.get(f'{day}:0')
    if ticket is None:
        return 'no first reservation in this environment'
    if not isinstance(ticket, str) or not re.fullmatch('[a-f0-9]{48}', ticket):
        return 'unexpected reservation format'
    entry = store.get('call:' + ticket)
    if not entry:
        return 'reserved; no call recorded (check generate activity before retrying)'
    try:
        result = lookup(entry[0]).get(timeout=0)
    except TimeoutError:
        return 'reserved; call recorded, no result yet'
    except Exception:
        return 'reserved; call recorded, result unavailable (inspect generate logs)'
    if isinstance(result, dict):
        code = result.get('error')
        if result.get('closed') is True:
            return 'reserved; session closed (review local checkpoints)'
        if code in ('weights', 'idle', 'startup', 'generation', 'expired', 'model'):
            return 'reserved; worker reported ' + code
        choices = result.get('choices')
        if isinstance(choices, list) and choices and isinstance(choices[0], dict):
            if choices[0].get('finish_reason') == 'stop':
                return 'reserved; worker returned a completion (delivery and format not verified)'
            return 'reserved; incomplete completion'
    return 'reserved; unexpected result format'


if __name__ == '__main__':
    today = datetime.now(timezone.utc).date()
    for day in (today, today - timedelta(days=1)):
        try:
            message = status(modal.Dict.from_name('charcha-starts'), day, modal.FunctionCall.from_id)
        except Exception:
            message = 'ledger unreadable; check Modal CLI account and environment'
        print(day, 'UTC slot 1:', message)
