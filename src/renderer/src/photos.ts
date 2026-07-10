/** 信件照片的地址:由主进程的 kokoro-img 协议解析到本地文件 */
export function photoUrl(characterId: string, fileName: string): string {
  return `kokoro-img://photo/${encodeURIComponent(characterId)}/${encodeURIComponent(fileName)}`
}
