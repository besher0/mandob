'use strict';
const {HttpError}=require('./auth');

// Bound expensive workbook parsing/generation across all spreadsheet routes.
// No queue: a saturated process returns a retryable failure without retaining
// more workbook work in memory. Slots are held until the actual work settles.
function createSpreadsheetLimiter(limit=2){
  if(!Number.isSafeInteger(limit)||limit<1||limit>8)
    throw new TypeError('Invalid spreadsheet concurrency limit');
  let active=0;
  return async function withWork(work){
    if(active>=limit){
      const error=new HttpError(503,'الخادم مشغول بمعالجة ملفات Excel، أعد المحاولة بعد قليل');
      error.code='SPREADSHEET_BUSY';
      throw error;
    }
    active++;
    try{return await work();}
    finally{active--;}
  };
}
const withSpreadsheetWork=createSpreadsheetLimiter();
module.exports={createSpreadsheetLimiter,withSpreadsheetWork};
