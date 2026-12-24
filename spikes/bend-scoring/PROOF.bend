# Proofs for LAWS.bend. Each def fills the law of the same name.

import Base
import ./scoring.bend as S
import ./LAWS.bend as Laws

def Laws.riichi_parity_on(inp):
  (x, p) = inp
  match x:
    case Laws.TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      {==}

def Laws.riichi_parity_off(inp):
  (x, p) = inp
  match x:
    case Laws.TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      {==}

def Laws.riichi_clear_on(inp):
  (x, p) = inp
  match x:
    case Laws.TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      {==}

def Laws.riichi_clear_off(inp):
  (x, p) = inp
  match x:
    case Laws.TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      {==}

def Laws.riichi_award_on(inp):
  (x, p) = inp
  match x:
    case Laws.TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      match sticks:
        case 0n:
          {==}
        case 1n+q:
          {==}

def Laws.riichi_award_off(inp):
  (x, p) = inp
  match x:
    case Laws.TransferIn{scores, riichi, sticks, repeats, bottom, mode, winner, is_oya, pao, score_riichi, score_repeat, pay, agari_ron, dealt_in}:
      {==}

def Laws.zero_sum_transfer(inp):
  ?TODO

def Laws.zero_sum_chombo(inp):
  ?TODO

def Laws.conserve_transfer(inp):
  ?TODO

def Laws.conserve_chombo(inp):
  ?TODO

def Laws.chombo_mangan(inp):
  ?TODO
