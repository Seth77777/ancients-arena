# ============================================================
# RÉSEAU AlphaZero d'Ancients Arena — petit ResNet, têtes policy + value
#
# Entrées : plans (B, C, 30, 30) + vecteur global (B, G).
#   Le vecteur global est projeté puis AJOUTÉ à chaque case après la couche d'entrée.
# Sorties :
#   policy (B, POLICY_SIZE) : logits, ordre identique à ai/nn/encode.js :
#     [END] + 7 cartes 30×30 (MOVE, ATTACK, CAST0..3, WOLF) + [BUY × nItems] + [SELL × nItems]
#   value  (B, 1) : tanh, du point de vue du camp qui joue (+1 = victoire).
# Les dimensions viennent du fichier meta.json écrit par Node (tools/az/meta.js).
# ============================================================
import torch
import torch.nn as nn
import torch.nn.functional as F


class ResBlock(nn.Module):
    def __init__(self, ch):
        super().__init__()
        self.c1 = nn.Conv2d(ch, ch, 3, padding=1, bias=False)
        self.b1 = nn.BatchNorm2d(ch)
        self.c2 = nn.Conv2d(ch, ch, 3, padding=1, bias=False)
        self.b2 = nn.BatchNorm2d(ch)

    def forward(self, x):
        y = F.relu(self.b1(self.c1(x)))
        y = self.b2(self.c2(y))
        return F.relu(x + y)


class AZNet(nn.Module):
    def __init__(self, c_planes, g_dim, n_items, side=30, channels=32, blocks=4):
        super().__init__()
        self.side = side
        self.n_items = n_items
        self.stem = nn.Conv2d(c_planes, channels, 3, padding=1, bias=False)
        self.stem_bn = nn.BatchNorm2d(channels)
        self.g_proj = nn.Linear(g_dim, channels)
        self.blocks = nn.Sequential(*[ResBlock(channels) for _ in range(blocks)])
        # policy : 7 cartes de cases + scalaires (fin de tour, achats, ventes)
        self.p_conv = nn.Conv2d(channels, 7, 1)
        self.p_fc = nn.Linear(channels + g_dim, 1 + 2 * n_items)
        # value
        self.v_conv = nn.Conv2d(channels, 2, 1)
        self.v_fc1 = nn.Linear(2 * side * side + g_dim, 64)
        self.v_fc2 = nn.Linear(64, 1)

    def forward(self, planes, glob):
        x = self.stem_bn(self.stem(planes))
        x = F.relu(x + self.g_proj(glob)[:, :, None, None])
        x = self.blocks(x)
        b = x.shape[0]
        maps = self.p_conv(x).reshape(b, 7 * self.side * self.side)
        pooled = torch.cat([x.mean(dim=(2, 3)), glob], dim=1)
        sc = self.p_fc(pooled)                     # [END, BUY..., SELL...]
        policy = torch.cat([sc[:, :1], maps, sc[:, 1:]], dim=1)
        v = F.relu(self.v_conv(x)).reshape(b, -1)
        v = F.relu(self.v_fc1(torch.cat([v, glob], dim=1)))
        value = torch.tanh(self.v_fc2(v))
        return policy, value
