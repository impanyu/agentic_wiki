import ExcelJS from 'exceljs';
const wb=new ExcelJS.Workbook();await wb.xlsx.readFile(process.argv[2]);
for(const ws of wb.worksheets){console.log('== sheet',ws.name,ws.rowCount,ws.columnCount);for(let i=1;i<=Math.min(+process.argv[3]||8,ws.rowCount);i++){const r=ws.getRow(i).values;console.log(i,JSON.stringify(r).slice(0,400));}}
