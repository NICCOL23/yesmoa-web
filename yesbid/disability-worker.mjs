import {parentPort,workerData} from 'node:worker_threads';import {readDocument} from './disability-documents.mjs';
try{parentPort.postMessage({text:await readDocument(Buffer.from(workerData.bytes),workerData.name)})}catch(e){const reason=/page limit/i.test(e.message)?'PDF_PAGE_LIMIT':/Unsupported document format/i.test(e.message)?'UNSUPPORTED_FORMAT':/Unreadable PDF page/i.test(e.message)?'PDF_OCR_UNREADABLE':/size|depth|safety|member limit/i.test(e.message)?'DOCUMENT_RESOURCE_LIMIT':'DOCUMENT_UNREADABLE';parentPort.postMessage({error:reason})}

