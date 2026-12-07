// Each lucide-react icon module also exports its raw SVG node list, which the
// post designer draws as plain <svg> (works in the browser and in next/og).
declare module 'lucide-react/dist/esm/icons/*.js' {
  export const __iconNode: [string, Record<string, string>][]
}
