from pathlib import Path

p = Path(__file__).with_name("page.tsx")
text = p.read_text(encoding="utf-8")
start = text.find('          <Card\n            id="notes"')
end = text.find("        </div>\n\n        <div>\n          <Card className=\"rounded-xl \">", start)
if start < 0 or end < 0:
    raise SystemExit(f"bounds {start} {end}")
notes = text[start:end]
text = text[:start] + text[end:]
anchor = '          <PagePanel title="Site visits"'
if anchor not in text:
    raise SystemExit("anchor missing")
text = text.replace(anchor, notes + anchor, 1)
p.write_text(text, encoding="utf-8")
print("moved notes")
