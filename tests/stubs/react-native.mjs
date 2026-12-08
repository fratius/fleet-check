// Stand-in for react-native in Node tests (tests/alias.mjs): the app's lib code only asks which platform it runs on.
export const Platform = { OS: 'web', select: (o) => o.web ?? o.default };
