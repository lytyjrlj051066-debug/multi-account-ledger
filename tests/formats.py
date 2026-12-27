"""Synthetic bank exports for the optional file-format checks. Standard library only."""
from pathlib import Path
import sys
import zipfile
from xml.sax.saxutils import escape

output = Path(sys.argv[1])
output.mkdir(exist_ok=True, parents=True)
header = '交易时间,交易类型,交易对方,收/支,金额(元),支付方式,当前状态,交易单号,原交易单号,退款单号'
lines = [
    header,
    '2026-06-01 08:01:02,普通消费,虚构商户,支出,50.00,零钱,支付成功,ORDER01,,',
    '2026-06-02 09:01:02,退款,虚构商户,收入,10.00,零钱,退款成功,ORDER01,ORDER01,RF1',
    '2026-06-03 09:01:02,退款,虚构商户,收入,10.00,零钱,退款成功,ORDER01,ORDER01,RF2',
]
csv = '支付宝交易明细\r\n' + '\r\n'.join(lines).replace('零钱', '余额').replace('交易单号,原', '支付宝交易号,原')
(output / 'mock-gbk.csv').write_bytes(csv.encode('gb18030'))
(output / 'mock-utf16.tsv').write_bytes(('微信支付账单\n' + '\n'.join(lines)).replace(',', '\t').encode('utf-16'))
data = []
for n, line in enumerate(lines, 1):
    cells = []
    for col, text in enumerate(line.split(',')):
        value = escape(text)
        cells.append(f'<c r="{chr(65+col)}{n}" t="inlineStr"><is><t>{value}</t></is></c>')
    data.append(f'<row r="{n}">' + ''.join(cells) + '</row>')

ns = 'http://schemas.openxmlformats.org'
main = ns + '/spreadsheetml/2006/main'
rel = ns + '/officeDocument/2006/relationships'
sheet = f'<worksheet xmlns="{main}"><sheetData>' + ''.join(data) + '</sheetData></worksheet>'
book = f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets><sheet name="虚构明细" sheetId="1" r:id="rId1"/></sheets></workbook>'

def relationship(kind, target):
    return (f'<Relationships xmlns="{ns}/package/2006/relationships">'
            f'<Relationship Id="rId1" Type="{rel}/{kind}" Target="{target}"/></Relationships>')

ct = (f'<Types xmlns="{ns}/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
with zipfile.ZipFile(output / 'mock.xlsx', 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', ct)
    z.writestr('_rels/.rels', relationship('officeDocument', 'xl/workbook.xml'))
    z.writestr('xl/workbook.xml', book)
    z.writestr('xl/_rels/workbook.xml.rels', relationship('worksheet', 'worksheets/sheet1.xml'))
    z.writestr('xl/worksheets/sheet1.xml', sheet)
