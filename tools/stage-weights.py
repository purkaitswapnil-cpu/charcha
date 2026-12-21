"""Admin only. No deployment and no GPU submission."""
import argparse
import modal

parser = argparse.ArgumentParser()
parser.add_argument('--model', choices=['qwen','omni'], default='qwen')
parser.add_argument('--authorize-cpu-download', action='store_true', required=True)
args = parser.parse_args()
prepare = modal.Function.from_name('charcha-inference','prepare_weights')
prepare.remote(model=args.model, authorize_cpu_download=args.authorize_cpu_download)
print('Pinned weights prepared. Check Modal usage; CPU and storage may cost credits.')
