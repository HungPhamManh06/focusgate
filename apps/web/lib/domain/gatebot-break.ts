const ideas = [
  [
    60,
    "Đứng dậy nếu có thể, đi vài bước rồi uống một ngụm nước.",
    "Stand if you can, take a few steps and sip some water.",
  ],
  [
    90,
    "Đứng dậy nếu thấy thoải mái và cất một món đồ trên bàn.",
    "If comfortable, stand up and put one thing on your desk away.",
  ],
  [
    120,
    "Nếu tiện, đứng dậy đi tới cửa sổ và nhìn ra xa.",
    "If you can, walk to a window and look outside.",
  ],
  [
    30,
    "Nếu có thể, đứng lên, thả lỏng vai rồi ngồi lại.",
    "If comfortable, stand up, relax your shoulders and sit back down.",
  ],
] as const;
const seated = [
  [
    20,
    "Ngồi thoải mái và nhìn ra xa màn hình.",
    "Sit comfortably and look away from the screen.",
  ],
  [
    45,
    "Đặt tay xuống, thả lỏng vai và uống một ngụm nước.",
    "Rest your hands, relax your shoulders and sip some water.",
  ],
  [
    60,
    "Sắp xếp lại một góc bàn trong tầm tay.",
    "Tidy a small area of your desk within reach.",
  ],
  [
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
    ([duration]) => duration <= budget,
  );
  const item = options[index % options.length];
  if (!item) return null;
  return {
    seconds: item[0],
    text: vi ? item[1] : item[2],
    count: options.length,
  };
}
