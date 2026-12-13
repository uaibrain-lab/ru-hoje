import test from 'node:test';
import assert from 'node:assert/strict';
import {hoursFor,currentOpening,weeklySummary} from '../public/assets/hours.js';
import {isNonOperatingDay} from '../public/assets/date-availability.js';
const c=globalThis.HubAcademicCalendar;
const time=(iso,h='12:00')=>new Date(iso+'T'+h+':00-03:00');
test('CEPE: fronteiras de férias e semestre',()=>{
  for(const [iso,expected] of [['2026-12-07','feriasRecessos'],['2027-02-26','feriasRecessos'],['2027-03-01','diasUteis'],['2027-07-05','feriasRecessos'],['2027-08-02','diasUteis'],['2027-12-06','feriasRecessos']])assert.equal(c.transportDay(time(iso)).category,expected);
  assert.equal(c.transportDay(time('2026-12-13')).operates,false);
  assert.equal(c.transportDay(time('2027-01-09')).category,'sabado');
  assert.equal(c.localDate(new Date('2027-03-01T02:59:00Z')).iso,'2027-02-28');
});
test('Fump: horários, unidades fechadas, exceções e retorno',()=>{
  for(const id of ['setorial-i','direito']){assert.deepEqual(hoursFor(id,'2026-12-14'),[]);assert.match(currentOpening(id,time('2026-12-14')).message,/férias/);assert.ok(hoursFor(id,'2027-03-01').length);}
  assert.deepEqual(hoursFor('setorial-ii','2026-12-07'),[]);
  assert.deepEqual(hoursFor('saude','2026-12-07'),[]);
  assert.deepEqual(hoursFor('saude','2026-12-08'),[]);
  for(const iso of ['2026-12-07','2026-12-08','2026-12-09'])assert.deepEqual(hoursFor('ica',iso).map(x=>[x.id,x.start,x.end]),[['almoco','11:00','13:00']]);
  for(const iso of ['2026-12-24','2026-12-25','2026-12-31','2027-01-01','2027-01-09'])for(const id of ['saude','setorial-ii','ica'])assert.deepEqual(hoursFor(id,iso),[]);
  assert.deepEqual(hoursFor('saude','2027-01-04').map(x=>[x.start,x.end]),[['07:00','08:00'],['11:00','13:00'],['17:00','19:00']]);
  assert.equal(hoursFor('ica','2027-01-04').length,1);
  assert.equal(isNonOperatingDay('2026-12-14','setorial-i'),true);
  assert.equal(weeklySummary('saude','2026-12-24')[0].services.length,0);
  assert.equal(hoursFor('saude','2027-03-01')[1].end,'14:00');
});
