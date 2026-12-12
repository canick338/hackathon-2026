import fs from 'node:fs';
import { buildSchedulePlan, findMeetingOptions, STRATEGIES } from '../src/services/planner.js';

const { operation, input, mode, requestId, excludePlacement } = JSON.parse(fs.readFileSync(0, 'utf8'));
const request = input.allRequests.find((item) => item.id === requestId);
let result;
switch (operation) {
  case 'variants':
    result = STRATEGIES.map((item) => buildSchedulePlan(input, item.id));
    break;
  case 'plan':
    if (!STRATEGIES.some((item) => item.id === mode)) throw new Error('Unknown mode');
    result = buildSchedulePlan(input, mode);
    break;
  case 'options':
    result = request ? findMeetingOptions(input, request, mode, excludePlacement) : [];
    break;
  default:
    throw new Error('Unknown operation');
}
process.stdout.write(JSON.stringify(result));
