export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'chore'],
    ],
    'scope-enum': [
      2,
      'always',
      ['room', 'calculator', 'compass', 'storage', 'auth', 'ui', 'i18n', 'ci'],
    ],
    'subject-case': [2, 'never', ['upper-case', 'pascal-case', 'start-case']],
    'issue-reference-required': [2, 'always'],
  },
  plugins: [
    {
      rules: {
        'issue-reference-required': (parsed) => {
          const { subject } = parsed;
          if (!subject) {
            return [false, 'subject is required'];
          }
          // Pattern: ends with (#N) or (#N, #M, ...) — issue reference required
          const issuePattern = /\(#\d+(?:,\s*#\d+)*\)$/;
          if (!issuePattern.test(subject)) {
            return [
              false,
              'subject must end with issue reference like (#21) or (#21, #22)',
            ];
          }
          return [true];
        },
      },
    },
  ],
};
