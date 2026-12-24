// @vitest-environment jsdom
import {beforeEach,describe,it,expect} from "vitest";
import {legacyAcsStoragePresent,listOfflineRecords,saveOfflineRecord,clearAppliedOfflineRecords} from "./acsOfflineStore";
import {listJourneys,saveJourney,removeJourney} from "./acsJourneyStore";
describe("isolamento de armazenamento legado ACS",()=>{
 beforeEach(()=>localStorage.clear());
 it("identifica presença sem devolver ou apagar dados legados",()=>{
  localStorage.setItem("matrixia:acs:offline-records",JSON.stringify([{payload:{fixture:"protegido"}}]));
  localStorage.setItem("matrixia:acs:journeys","[fixture]");
  expect(legacyAcsStoragePresent()).toBe(true);expect(listOfflineRecords()).toEqual([]);expect(listJourneys()).toEqual([]);
  expect(()=>clearAppliedOfflineRecords()).toThrow();expect(()=>removeJourney("fixture")).toThrow();
  expect(localStorage.length).toBe(2);
 });
 it("bloqueia novas gravações em texto aberto",()=>{
  expect(()=>saveOfflineRecord({} as never)).toThrow();expect(()=>saveJourney({} as never)).toThrow();expect(localStorage.length).toBe(0);
 });
});
