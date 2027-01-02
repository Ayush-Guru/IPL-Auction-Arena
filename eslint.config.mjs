import tsParser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';

/* Har page test se pehle yahi galti pakadni hai.
   `window.status` (aur aise hi `name`, `length`, `event`, `top`, `self`) ek string
   hai, isliye `status.toLowerCase()` par TypeScript chup rehta hai par browser me
   ReferenceError se poora page gir jaata hai. Ye rule un globals ko import karna
   hi mana kar deta hai, to galti compile-time par pakdi jaati hai. */
const accidentalGlobals = ['status', 'name', 'length', 'event', 'origin', 'top', 'self', 'parent'];

export default [
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-restricted-globals': [
        'error',
        ...accidentalGlobals.map((name) => ({
          name,
          message: `Yeh browser global "${name}" hai. Isse padhne par runtime ReferenceError/poora page crash aa sakta hai — local variable banao.`,
        })),
      ],
    },
  },
];
