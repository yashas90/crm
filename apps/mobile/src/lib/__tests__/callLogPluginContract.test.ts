import fs from "node:fs";
import path from "node:path";

const source = fs.readFileSync(
  path.join(__dirname, "../../../plugins/withCallLogModule.js"),
  "utf8",
);

describe("call log plugin contract", () => {
  it("matches only Android outgoing rows and rejects other directions in the generated module", () => {
    expect(source).toContain("Calls.OUTGOING_TYPE");
    expect(source).toContain("callType != 100");
    expect(source).toContain("101 is VoWiFi incoming");
    const outgoing = source.slice(
      source.indexOf("fun matchOutgoing"),
      source.indexOf("fun matchCustomerCalls"),
    );
    expect(outgoing).not.toContain("callType == 101");
    expect(source).toContain("fun matchCustomerCalls");
    expect(source).toContain("callType == 101");
    expect(source).toContain("indianMobileKey");
    expect(source).not.toContain("phoneLast10");
    expect(source).not.toContain("substring(digits.length - 10)");
    expect(source).not.toContain("takeLast(10)");
    expect(source).toContain('OutgoingMatch("ambiguous")');
    expect(source).toContain('OutgoingMatch("no_match")');
    expect(source).toContain('OutgoingMatch("read_failed")');
    expect(source).toContain('OutgoingMatch("permission_denied")');
    expect(source).not.toContain("CALL_PHONE");
    expect(source).toContain("fun listSimSubscriptions");
    expect(source).toContain("READ_PHONE_STATE");
    expect(source).toContain("if (!keys.contains(key)) continue");
  });

  it("does not query the broad call history", () => {
    const recent = source.slice(source.indexOf("fun getRecentCalls"));
    expect(recent).toContain("promise.resolve(Arguments.createArray())");
    expect(recent).not.toContain("contentResolver.query");
  });
});
