import { testCommand } from './run.js';

testCommand(
  'fails to parse exactly the real-world XML and DTD files in script/known-failures.txt',
  ['script/parse-examples', '--check', '--private-process-group'],
  1_800_000
);
