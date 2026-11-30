const COLOR_LABEL = { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };
const VALUE_LABEL = {
  reverse: 'Reverse',
  skip: 'Skip',
  wild: 'Wild',
  wild4: 'Wild +4'
};

export function parseCardCount(value, fallback = 1) {
  const n = Number.parseInt(String(value ?? '').replace('+', ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function formatPenalty(penalty) {
  if (penalty == null || penalty === '') return '+2';
  const raw = String(penalty);
  return raw.startsWith('+') ? raw : `+${raw}`;
}

function formatCardName(item) {
  const color =
    item?.color && item.color !== 'wild' ? `${COLOR_LABEL[item.color] || item.color} ` : '';
  const val = VALUE_LABEL[item?.value] ?? item?.value ?? '';
  return `${color}${val}`.trim();
}

function sameTurnGroup(a, b) {
  if (!a || !b || a.turnSeq == null || b.turnSeq == null) return false;
  if (a.turnSeq !== b.turnSeq) return false;
  if (a.playerId && b.playerId) return a.playerId === b.playerId;
  return a.player === b.player;
}

function collapseConsecutiveDraws(items) {
  const out = [];
  for (const item of items) {
    const prev = out[out.length - 1];
    if (item.action === 'drew' && prev?.action === 'drew') {
      const total = parseCardCount(prev.value, 1) + parseCardCount(item.value, 1);
      out[out.length - 1] = { ...prev, value: `+${total}` };
    } else {
      out.push(item);
    }
  }
  return out;
}

function expandItemRows(item) {
  const cardText = formatCardName(item);
  if (item.action === 'open') {
    return [{ id: item.id, kind: 'open', text: `Opened ${cardText}`, item }];
  }
  if (item.action === 'drew') {
    const count = parseCardCount(item.value, 1);
    return [
      {
        id: item.id,
        kind: 'drew',
        text: `Drew ${count} ${count === 1 ? 'card' : 'cards'}`,
        item: { ...item, value: `+${count}` }
      }
    ];
  }
  if (item.action === 'wrong') {
    const wrongPrefix = item.twinCount > 1 ? 'Threw twin' : 'Threw';
    const penText =
      item.stackPenalty > 0
        ? item.reason === 'failed_uno'
          ? 'Stack + wrong + failed UNO'
          : 'Stack + wrong penalty'
        : item.reason === 'failed_uno'
          ? 'Wrong card + failed UNO'
          : 'Wrong card penalty';
    const penVal = formatPenalty(item.penalty);
    return [
      { id: `${item.id}_throw`, kind: 'wrong', text: `${wrongPrefix} ${cardText}`, item },
      {
        id: `${item.id}_pen`,
        kind: 'penalty',
        text: penText,
        item: { id: `${item.id}_pen`, action: 'penalty', color: null, value: penVal }
      }
    ];
  }
  if (item.action === 'penalty') {
    const label =
      item.reason === 'failed_uno' || item.reason === 'false_uno'
        ? 'Failed UNO'
        : item.reason === 'card_draw'
          ? item.byPlayer
            ? `Hit by ${item.byPlayer}`
            : 'Draw penalty'
          : item.reason === 'table_vote'
            ? 'Table vote penalty'
            : 'Table penalty';
    return [{ id: item.id, kind: 'penalty', text: label, item }];
  }
  if (item.action === 'caught') {
    return [
      {
        id: item.id,
        kind: 'caught',
        text: item.catcherName ? `Caught by ${item.catcherName}` : 'Caught UNO',
        item
      }
    ];
  }
  if (item.action === 'timeout') {
    return [{ id: item.id, kind: 'timeout', text: 'Timed out', item }];
  }
  if (item.action === 'passed') {
    return [{ id: item.id, kind: 'passed', text: 'Passed turn', item }];
  }
  if (item.action === 'kicked' || item.action === 'left') {
    return [
      {
        id: item.id,
        kind: item.action,
        text: item.action === 'kicked' ? 'Voted out' : 'Left match',
        item
      }
    ];
  }

  const playText =
    item.action === 'wild'
      ? `Played ${VALUE_LABEL[item.value] || 'Wild'}`
      : item.action === 'twin'
        ? `Twin ${cardText}`
        : `Played ${cardText}`;

  const rows = [
    {
      id: item.id,
      kind: item.action || 'played',
      text: playText,
      unoSafe: Boolean(item.unoSafe),
      item
    }
  ];

  if (item.winnerRank != null) {
    rows.push({
      id: `${item.id}_win`,
      kind: 'win',
      text: `Finished #${item.winnerRank}`,
      rank: item.winnerRank,
      item: { id: `${item.id}_win`, action: 'win', rank: item.winnerRank }
    });
  }

  return rows;
}

export function buildHistoryTurnGroups(entries = [], { myId = null, myName = '' } = {}) {
  const groups = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && sameTurnGroup(last.head, entry)) {
      last.raw.push(entry);
    } else {
      groups.push({ head: entry, raw: [entry] });
    }
  }

  return groups.map(({ head, raw }) => {
    // reverse within a turn so actions read chronologically top-to-bottom
    const chronological = collapseConsecutiveDraws([...raw].reverse());
    const rows = chronological.flatMap(expandItemRows);
    const isTable = head.action === 'open' && !head.playerId && head.player === 'Table';
    const isMe =
      !isTable &&
      Boolean(head.playerId ? myId && head.playerId === myId : myName && head.player === myName);

    return {
      id: head.id,
      player: head.player || 'Player',
      isTable,
      isMe,
      rows
    };
  });
}
