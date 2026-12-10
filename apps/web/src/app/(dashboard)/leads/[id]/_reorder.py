from pathlib import Path

p = Path(__file__).with_name("page.tsx")
text = p.read_text(encoding="utf-8")

text = text.replace(
    """      {/* Hero header */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-white/10 dark:bg-white/5">""",
    """      <PagePanel title="Customer summary" description="Identity, source, and the numbers already stored on this lead.">
      <div>""",
    1,
)

old_hero_close = """        </div>
      </div>

      <section
        aria-label="Customer overview"
"""
new_hero_close = """        </div>
      </PagePanel>

      <PagePanel title="Status and assigned executive" description="Pipeline status and the executive who owns this customer.">
      <section
        aria-label="Customer overview"
"""
if old_hero_close not in text:
    raise SystemExit("hero close not found")
text = text.replace(old_hero_close, new_hero_close, 1)

old_section_close = """      </section>

      {showEdit ? (
"""
new_section_close = """      </section>
      </PagePanel>

      {showEdit ? (
"""
if old_section_close not in text:
    raise SystemExit("section close not found")
text = text.replace(old_section_close, new_section_close, 1)

status_start = text.find(
    '      <PagePanel title="Status and assigned executive"'
)
status_end = text.find("      {showEdit ? (", status_start)
if status_start < 0 or status_end < 0:
    raise SystemExit("status panel bounds missing")
status_block = text[status_start:status_end]
text = text[:status_start] + text[status_end:]
contact_end = """            </CardContent>
          </Card>

          <LeadAdInfoPanel
"""
if contact_end not in text:
    raise SystemExit("contact end not found")
text = text.replace(contact_end, "            </CardContent>\n          </Card>\n\n" + status_block + "          <LeadAdInfoPanel\n", 1)

text = text.replace(
    """      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left column ~40% */}
        <div className="space-y-4 lg:col-span-2">""",
    """      <div className="space-y-6">
        <div className="space-y-4">""",
    1,
)
text = text.replace(
    """        {/* Right column ~60% */}
        <div className="lg:col-span-3">""",
    """        <div>""",
    1,
)
text = text.replace(
    '<CardTitle className="text-base">Contact details</CardTitle>',
    '<CardTitle className="text-base">Contact actions</CardTitle>',
    1,
)

follow = """          <LeadLinkedUnitPanel linkedUnit={linkedUnit} isLoading={linkedUnitLoading} />
"""
insert = """          <PagePanel title="Activity timeline" description="Notes, status changes, and other activity already recorded.">
            <LeadActivityTimeline activities={lead.activities} />
          </PagePanel>

          <PagePanel title="Calls" description="Calls already logged against this customer.">
            {callsData ? (
              <LeadCallsPanel calls={callsData.items} />
            ) : (
              <p className="text-sm text-muted-foreground">Loading calls...</p>
            )}
          </PagePanel>

          <PagePanel title="Site visits" description="Visits scheduled or completed for this customer.">
            <LeadSiteVisitsPanel leadId={leadId} />
          </PagePanel>

          <PagePanel title="Bookings" description="The unit linked to this customer, when one exists.">
            <LeadLinkedUnitPanel linkedUnit={linkedUnit} isLoading={linkedUnitLoading} />
          </PagePanel>
"""
if follow not in text:
    raise SystemExit("linked unit not found")
text = text.replace(follow, insert, 1)

# Drop the duplicate tab entries for sections that are now on the page.
for snippet in [
    """                  <TabsTrigger value="timeline">Timeline</TabsTrigger>
""",
    """                  <TabsTrigger value="calls">Calls</TabsTrigger>
""",
    """                  <TabsTrigger value="site-visits">Site Visits</TabsTrigger>
""",
]:
    text = text.replace(snippet, "", 1)

text = text.replace(
    """              <Tabs defaultValue="timeline">""",
    """              <Tabs defaultValue="tasks">""",
    1,
)

for block in [
    """                <TabsContent value="timeline">
                  <LeadActivityTimeline activities={lead.activities} />
                </TabsContent>
""",
    """                <TabsContent value="calls">
                  {callsData ? (
                    <LeadCallsPanel calls={callsData.items} />
                  ) : (
                    <p className="text-sm text-muted-foreground">Loading calls...</p>
                  )}
                </TabsContent>
""",
    """                <TabsContent value="site-visits" className="pt-4">
                  <LeadSiteVisitsPanel leadId={leadId} />
                </TabsContent>
""",
]:
    if block not in text:
        raise SystemExit(f"missing block start {block[:40]!r}")
    text = text.replace(block, "", 1)

p.write_text(text, encoding="utf-8")
print("rewritten", p.stat().st_size)
