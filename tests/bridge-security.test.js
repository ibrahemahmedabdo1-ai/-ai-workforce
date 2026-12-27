import assert from "node:assert/strict";
import { test } from "node:test";
import { signBridgeDecision, signBridgeList, totpCode, verifyTotp } from "../api/_lib/bridge-security.js";

const secret="GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const id="11111111-1111-4111-8111-111111111111";
const actor="22222222-2222-4222-8222-222222222222";
test("owner TOTP accepts current and adjacent 30-second windows",()=>{
 const now=1_800_000_000_000,counter=Math.floor(now/30000);
 assert.equal(verifyTotp(secret,totpCode(secret,counter),now),true);
 assert.equal(verifyTotp(secret,totpCode(secret,counter-1),now),true);
 assert.equal(verifyTotp(secret,totpCode(secret,counter+1),now),true);
});
test("owner TOTP rejects malformed, wrong and missing factors",()=>{
 const now=1_800_000_000_000,counter=Math.floor(now/30000);
 assert.equal(verifyTotp(secret,"000000",now),false);
 assert.equal(verifyTotp(secret,"12345",now),false);
 assert.equal(verifyTotp("",totpCode(secret,counter),now),false);
 assert.equal(verifyTotp(secret,undefined,now),false);
});
test("bridge signatures bind request, decision and immutable owner identity",()=>{
 const ts="1800000000000",sig=signBridgeDecision("shared-secret",id,"approve",actor,ts);
 assert.equal(sig,signBridgeDecision("shared-secret",id,"approve",actor,ts));
 assert.notEqual(sig,signBridgeDecision("shared-secret",id,"reject",actor,ts));
 assert.notEqual(sig,signBridgeDecision("shared-secret",id,"approve","33333333-3333-4333-8333-333333333333",ts));
 assert.notEqual(sig,signBridgeDecision("shared-secret","44444444-4444-4444-8444-444444444444","approve",actor,ts));
});
test("request-list signature is scoped to GET requests and timestamp",()=>{
 assert.notEqual(signBridgeList("secret","100"),signBridgeList("secret","101"));
 assert.notEqual(signBridgeList("secret","100"),signBridgeDecision("secret",id,"approve",actor,"100"));
});
