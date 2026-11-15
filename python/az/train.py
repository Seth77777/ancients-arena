# ============================================================
# ENTRAÎNEMENT du réseau AlphaZero à partir du replay buffer, puis export ONNX.
#
#   python train.py --data D:/AncientsArena-AI/buffer --meta D:/AncientsArena-AI/meta.json
#                   --init <checkpoint.pt ou vide> --out D:/AncientsArena-AI/models/gen-0001
#                   [--steps 2000] [--batch 128] [--lr 1e-3] [--window 200000]
#
# Données : fichiers *.jsonl.gz écrits par Node (une ligne = un échantillon) :
#   { "p": [[indice, valeur], ...]  (plans dynamiques, indice = canal*900 + case),
#     "g": [vecteur global], "pi": [[indice_politique, proba], ...], "z": résultat (-1..1),
#     "w": poids optionnel }
# Les plans statiques (murs, zones, soin) sont reconstruits depuis meta.json.
# Pertes : entropie croisée policy (cibles = visites MCTS ; softmax sur les actions légales,
# masque "m" de l'échantillon) + erreur quadratique value + L2 (weight decay).
# Sorties : <out>.pt (checkpoint), <out>.onnx (inférence Node / navigateur), <out>.json (pertes).
# ============================================================
import argparse, glob, gzip, json, os, random, time
import numpy as np
import torch
import torch.nn.functional as F
from model import AZNet


def load_meta(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def compact(s):
    """Échantillon → tableaux NumPy compacts (≈ 10× moins de mémoire que des listes Python)."""
    p = s['p']
    return {
        'pi_idx': np.array([a for a, _ in p], dtype=np.int32) if p else np.zeros(0, np.int32),
        'pv': np.array([v for _, v in p], dtype=np.float16) if p else np.zeros(0, np.float16),
        'g': np.array(s['g'], dtype=np.float16),
        'ai': np.array([a for a, _ in s['pi']], dtype=np.int32),
        'ap': np.array([q for _, q in s['pi']], dtype=np.float32),
        'm': np.array(s.get('m', []), dtype=np.int32),
        'z': float(s['z']), 'w': float(s.get('w', 1.0)),
    }


def load_samples(data_dir, window):
    files = sorted(glob.glob(os.path.join(data_dir, '*.jsonl.gz')), key=os.path.getmtime)
    samples = []
    for fn in reversed(files):            # les plus récents d'abord, jusqu'à la fenêtre
        with gzip.open(fn, 'rt', encoding='utf-8') as f:
            rows = [compact(json.loads(line)) for line in f if line.strip()]
        samples.extend(reversed(rows))
        if len(samples) >= window:
            break
    return samples[:window]


class Batcher:
    def __init__(self, samples, meta):
        self.s = samples
        self.C, self.G, self.P = meta['C_PLANES'], meta['G_DIM'], meta['POLICY_SIZE']
        self.cells = meta['CELLS']
        static = np.zeros(meta['STATIC_PLANES'] * self.cells, dtype=np.float32)
        for i, v in meta['static']:
            static[i] = v
        self.static = static

    def batch(self, idx):
        b = len(idx)
        planes = np.zeros((b, self.C * self.cells), dtype=np.float32)
        planes[:, :self.static.shape[0]] = self.static
        glob_ = np.zeros((b, self.G), dtype=np.float32)
        pi = np.zeros((b, self.P), dtype=np.float32)
        legal = np.zeros((b, self.P), dtype=bool)
        z = np.zeros((b, 1), dtype=np.float32)
        w = np.ones((b,), dtype=np.float32)
        for k, i in enumerate(idx):
            s = self.s[i]
            planes[k, s['pi_idx']] = s['pv']
            glob_[k, :s['g'].shape[0]] = s['g']
            np.add.at(pi[k], s['ai'], s['ap'])
            legal[k, s['ai']] = True
            legal[k, s['m']] = True       # masque des actions légales (softmax sur elles seules)
            z[k, 0] = s['z']
            w[k] = s['w']
        side = int(round(self.cells ** 0.5))
        return (torch.from_numpy(planes.reshape(b, self.C, side, side)), torch.from_numpy(glob_),
                torch.from_numpy(pi), torch.from_numpy(legal), torch.from_numpy(z), torch.from_numpy(w))


def export_onnx(net, meta, path):
    net.eval()
    side = int(round(meta['CELLS'] ** 0.5))
    dummy = (torch.zeros(1, meta['C_PLANES'], side, side), torch.zeros(1, meta['G_DIM']))
    torch.onnx.export(net, dummy, path, input_names=['planes', 'global'], output_names=['policy', 'value'],
                      dynamic_axes={'planes': {0: 'batch'}, 'global': {0: 'batch'}, 'policy': {0: 'batch'}, 'value': {0: 'batch'}},
                      opset_version=17, dynamo=False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True)
    ap.add_argument('--meta', required=True)
    ap.add_argument('--init', default='')
    ap.add_argument('--out', required=True)
    ap.add_argument('--steps', type=int, default=2000)
    ap.add_argument('--batch', type=int, default=128)
    ap.add_argument('--lr', type=float, default=1e-3)
    ap.add_argument('--wd', type=float, default=1e-4)
    ap.add_argument('--window', type=int, default=200000)
    ap.add_argument('--channels', type=int, default=32)
    ap.add_argument('--blocks', type=int, default=4)
    ap.add_argument('--value-weight', type=float, default=1.0)
    ap.add_argument('--seed', type=int, default=0)
    args = ap.parse_args()
    random.seed(args.seed); torch.manual_seed(args.seed)

    meta = load_meta(args.meta)
    t0 = time.time()
    samples = load_samples(args.data, args.window)
    if not samples:
        raise SystemExit('Aucun échantillon dans ' + args.data)
    print(f'{len(samples)} échantillons chargés en {time.time() - t0:.1f}s', flush=True)
    bt = Batcher(samples, meta)
    net = AZNet(meta['C_PLANES'], meta['G_DIM'], meta['N_ITEMS'], channels=args.channels, blocks=args.blocks)
    if args.init and os.path.exists(args.init):
        ck = torch.load(args.init, map_location='cpu')
        net.load_state_dict(ck['model'])
        print('reprise depuis', args.init, flush=True)
    opt = torch.optim.AdamW(net.parameters(), lr=args.lr, weight_decay=args.wd)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, args.steps))
    hist = []
    net.train()
    n = len(samples)
    for step in range(1, args.steps + 1):
        idx = random.sample(range(n), min(args.batch, n))
        planes, glob_, pi, mask, z, w = bt.batch(idx)
        logits, v = net(planes, glob_)
        # entropie croisée, softmax restreint aux actions légales (masque)
        logits = logits.masked_fill(~mask, -1e9)
        lp = F.log_softmax(logits, dim=1)
        p_loss = -(pi * lp.masked_fill(~mask, 0)).sum(1)
        v_loss = (v - z).pow(2).squeeze(1)
        loss = ((p_loss + args.value_weight * v_loss) * w).mean()
        opt.zero_grad(); loss.backward(); opt.step(); sched.step()
        if step % 100 == 0 or step == args.steps:
            rec = {'step': step, 'loss': loss.item(), 'policy': p_loss.mean().item(), 'value': v_loss.mean().item()}
            hist.append(rec)
            print(json.dumps(rec), flush=True)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    torch.save({'model': net.state_dict(), 'args': vars(args), 'meta': {k: meta[k] for k in ('C_PLANES', 'G_DIM', 'POLICY_SIZE', 'N_ITEMS')}}, args.out + '.pt')
    export_onnx(net, meta, args.out + '.onnx')
    with open(args.out + '.json', 'w', encoding='utf-8') as f:
        json.dump({'samples': n, 'steps': args.steps, 'history': hist, 'seconds': time.time() - t0}, f)
    print('modèle écrit :', args.out + '.onnx', flush=True)


if __name__ == '__main__':
    main()
