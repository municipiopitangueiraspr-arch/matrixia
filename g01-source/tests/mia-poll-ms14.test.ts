import {test} from 'node:test';
import assert from 'node:assert/strict';
import {miaPollDelay,waitForMiaPoll} from '../web/mia-poll.ts';
test('MIA mantém resposta rápida inicial e reduz consultas enquanto espera',()=>{
 assert.equal(miaPollDelay(0),1500);assert.equal(miaPollDelay(11999),1500);
 assert.equal(miaPollDelay(12000),3000);assert.equal(miaPollDelay(44999),3000);
 assert.equal(miaPollDelay(45000),5000);
 let elapsed=0,polls=0;while(elapsed<180000){polls++;elapsed+=miaPollDelay(elapsed);}
 assert.equal(polls,46);
});
test('cancelar interrompe imediatamente até a espera mais longa',async()=>{
 const c=new AbortController();const pending=waitForMiaPoll(5000,c.signal);c.abort();
 await assert.rejects(pending,/Conversa cancelada/);
 await assert.rejects(waitForMiaPoll(5000,c.signal),/Conversa cancelada/);
 await waitForMiaPoll(1,new AbortController().signal);
});
