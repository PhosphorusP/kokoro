/**
 * 图片处理:全部交给 macOS 自带的 sips。
 * HEIF/HEIC 的解码由系统完成,应用不打包任何编解码库,避开 license/patent 问题;
 * 顺带把所有格式(含 AirDrop 落盘的 .heic)归一成缩放过的 JPEG——
 * 这也是 MiMo 多模态接口接受的格式(它不收 HEIF)。
 */
import { execFile } from 'child_process'
import { promisify } from 'util'
import { copyFileSync, mkdirSync } from 'fs'
import { extname, join } from 'path'
import { randomBytes } from 'crypto'

const execFileAsync = promisify(execFile)

/** 长边超过这个值就缩小;既省磁盘,也省多模态模型的 image token */
const MAX_DIMENSION = 1600
const JPEG_QUALITY = 85

/** 没有 sips 的平台(非 macOS)只收这些能直接用的格式 */
const PASSTHROUGH_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp'])

async function sips(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('sips', args, { timeout: 30_000 })
  return stdout
}

async function readDimensions(filePath: string): Promise<{ width: number; height: number }> {
  const output = await sips(['-g', 'pixelWidth', '-g', 'pixelHeight', filePath])
  const width = Number(output.match(/pixelWidth:\s*(\d+)/)?.[1])
  const height = Number(output.match(/pixelHeight:\s*(\d+)/)?.[1])
  // 非图片文件 sips 会输出 "pixelWidth: <nil>" 且 exit 0,这里统一当作失败
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`不是能读的图片: ${filePath}`)
  }
  return { width, height }
}

function newPhotoFileName(): string {
  return `photo_${randomBytes(4).toString('hex')}.jpg`
}

/**
 * 把一张用户给的图(任意 sips 认识的格式,含 HEIC)处理成 JPEG 写入 destDir。
 * 返回落盘后的文件名。失败时抛错。
 */
export async function importPhoto(sourcePath: string, destDir: string): Promise<string> {
  mkdirSync(destDir, { recursive: true })
  const fileName = newPhotoFileName()
  const destPath = join(destDir, fileName)

  if (process.platform !== 'darwin') {
    // 没有 sips 就不做转码:常见 web 格式原样复制,其余(含 HEIF)拒绝
    const ext = extname(sourcePath).toLowerCase()
    if (!PASSTHROUGH_EXTENSIONS.has(ext)) {
      throw new Error(`此平台不支持该图片格式: ${ext || '(无扩展名)'}`)
    }
    const kept = fileName.replace(/\.jpg$/, ext === '.jpeg' ? '.jpg' : ext)
    copyFileSync(sourcePath, join(destDir, kept))
    return kept
  }

  const { width, height } = await readDimensions(sourcePath)
  const args = ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(JPEG_QUALITY)]
  // --resampleHeightWidthMax 会把小图放大,所以只在超出时缩
  if (Math.max(width, height) > MAX_DIMENSION) {
    args.push('--resampleHeightWidthMax', String(MAX_DIMENSION))
  }
  await sips([...args, sourcePath, '--out', destPath])
  return fileName
}

export function mimeTypeOf(fileName: string): string {
  const ext = extname(fileName).toLowerCase()
  switch (ext) {
    case '.png':
      return 'image/png'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    default:
      return 'image/jpeg'
  }
}
