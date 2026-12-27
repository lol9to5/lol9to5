import {build} from 'vite'
import {writeFileSync, readFileSync} from 'node:fs'
import react from '@vitejs/plugin-react'
await build({root:'preview',configFile:false,plugins:[react()],publicDir:'../public',base:'./',
 build:{outDir:'../docs',emptyOutDir:true,reportCompressedSize:false}})
writeFileSync('docs/.nojekyll','')
writeFileSync('docs/NOTICE.txt',['react','react-dom','scheduler','lucide-react'].map(pkg=>
 pkg+'\n'+readFileSync('node_modules/'+pkg+'/LICENSE','utf8')).join('\n\n'))
