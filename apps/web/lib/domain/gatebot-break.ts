const ideas = [
  [ "water",
    60,
    "Đứng dậy nếu có thể, đi vài bước rồi uống một ngụm nước.",
    "Stand if you can, take a few steps and sip some water.",
  ],
  [ "desk",
    90,
    "Đứng dậy nếu thấy thoải mái và cất một món đồ trên bàn.",
    "If comfortable, stand up and put one thing on your desk away.",
  ],
  [ "view",
    120,
    "Nếu tiện, đứng dậy đi tới cửa sổ và nhìn ra xa.",
    "If you can, walk to a window and look outside.",
  ],
  [ "stretch",
    30,
    "Nếu có thể, đứng lên, thả lỏng vai rồi ngồi lại.",
    "If comfortable, stand up, relax your shoulders and sit back down.",
  ],
] as const;
const seated = [
  [ "view",
    20,
    "Ngồi thoải mái và nhìn ra xa màn hình.",
    "Sit comfortably and look away from the screen.",
  ],
  [ "water",
    45,
    "Đặt tay xuống, thả lỏng vai và uống một ngụm nước.",
    "Rest your hands, relax your shoulders and sip some water.",
  ],
  [ "desk",
    60,
    "Sắp xếp lại một góc bàn trong tầm tay.",
    "Tidy a small area of your desk within reach.",
  ],
  [ "rest",
    30,
    "Để điện thoại sang bên và nhắm mắt nghỉ một chút.",
    "Put your phone aside and close your eyes for a moment.",
  ],
] as const;
export function breakIdea(
  seconds: number,
  index: number,
  sitting: boolean,
  vi: boolean,
) {
  const budget = Math.min(300, Math.floor(seconds));
  const options = [...(sitting ? seated : ideas)].filter(
    ([, duration]) => duration <= budget,
  );
  const item = options[index % options.length];
  if (!item) return null;
  return {
    icon: item[0],
    seconds: item[1],
    text: vi ? item[2] : item[3],
    count: options.length,
  };
}

/** Rotation must still work when the previous activity no longer fits. */
export function anotherIdea(
  left: number,
  sitting: boolean,
  current: ReturnType<typeof breakIdea>,
  vi: boolean,
) {
  const first = breakIdea(left, 0, sitting, vi);
  if (!first) return null;
  for (let i = 0; i < first.count; i++) {
    const item = breakIdea(left, i, sitting, vi);
    if (item?.text !== current?.text) continue;
    return first.count > 1 ? (i + 1) % first.count : null;
  }
  return 0;
}
