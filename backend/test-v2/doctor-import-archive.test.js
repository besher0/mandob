'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ExcelJS=require('exceljs');
const {parseXlsx}=require('../src/doctor-import-service');

async function workbookBytes(extra){
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet('Doctors');
  sheet.addRow(['Name','Doctor Geo Name','Specialist']);
  sheet.addRow(['Test Doctor','Test Area','Cardiology']);
  if(extra)sheet.getCell('D2').value=extra;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

test('XLSX archive preflight accepts a normal medical import',async()=>{
  const rows=await parseXlsx(await workbookBytes());
  assert.equal(rows.length,1);
  assert.equal(rows[0].status,'valid');
  assert.equal(rows[0].name,'Test Doctor');
});

test('XLSX archive preflight rejects malformed archives',async()=>{
  await assert.rejects(parseXlsx(Buffer.from('not an xlsx archive')),
    error=>error.status===400);
});

test('XLSX archive preflight rejects compressed workbooks beyond the expanded-size limit',async()=>{
  const bytes=await workbookBytes('x'.repeat(21*1024*1024));
  assert.ok(bytes.length<5*1024*1024,'fixture must fit the compressed request limit');
  await assert.rejects(parseXlsx(bytes),
    error=>error.status===400&&error.message.includes('فك الضغط'));
});
