import {parentPort,workerData} from 'node:worker_threads';import {readDocument} from './disability-documents.mjs';
try{parentPort.postMessage({text:await readDocument(Buffer.from(workerData.bytes),workerData.name)})}catch{parentPort.postMessage({error:'DOCUMENT_UNREADABLE'})}

