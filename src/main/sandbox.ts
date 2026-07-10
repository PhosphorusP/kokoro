import { Bash, InMemoryFs, MountableFs, OverlayFs, ReadWriteFs } from 'just-bash'
import { mkdirSync } from 'fs'
import { join } from 'path'
import {
  characterMindDir,
  charactersDir,
  hakaseChatArchiveDir,
  hakaseMindDir,
  lettersDir,
  repliesDir,
  visionNotesDir
} from './paths'

export interface Sandbox {
  exec: (command: string) => Promise<{ stdout: string; stderr: string; exitCode: number }>
}

const EXECUTION_LIMITS = {
  maxCommandCount: 1000,
  maxLoopIterations: 1000,
  maxCallDepth: 50
}

function createBash(mounts: Array<{ point: string; fs: OverlayFs | ReadWriteFs }>): Sandbox {
  const base = new InMemoryFs()
  const fs = new MountableFs({ base })
  for (const { point, fs: mounted } of mounts) {
    fs.mount(point, mounted)
  }
  const bash = new Bash({ fs, cwd: '/home/user', executionLimits: EXECUTION_LIMITS })
  return {
    exec: async (command: string) => {
      const result = await bash.exec(command)
      return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode }
    }
  }
}

/**
 * 角色的沙箱:
 *  /letters/pending   只读(送达但还没回的信)
 *  /letters/answered  只读(回过的信)
 *  /letters/photos    只读(信里照片的"所见"笔记,<照片文件名>.md)
 *  /replies           只读(自己过去写的回信)
 *  /mind              可写(memory.md)
 * 只挂载这一个角色的数据,别的角色物理上不可见;
 * outbox(用户已寄出但未送达的信)不挂载,角色看不到。
 * 照片本体(jpeg)不挂载:角色通过多模态模型写下的笔记来"看"。
 */
export function createCharacterSandbox(characterId: string): Sandbox {
  const pending = join(lettersDir(characterId), 'pending')
  const answered = join(lettersDir(characterId), 'answered')
  mkdirSync(pending, { recursive: true })
  mkdirSync(answered, { recursive: true })
  mkdirSync(visionNotesDir(characterId), { recursive: true })
  mkdirSync(repliesDir(characterId), { recursive: true })
  mkdirSync(characterMindDir(characterId), { recursive: true })
  return createBash([
    {
      point: '/letters/pending',
      fs: new OverlayFs({ root: pending, readOnly: true, mountPoint: '/' })
    },
    {
      point: '/letters/answered',
      fs: new OverlayFs({ root: answered, readOnly: true, mountPoint: '/' })
    },
    {
      point: '/letters/photos',
      fs: new OverlayFs({ root: visionNotesDir(characterId), readOnly: true, mountPoint: '/' })
    },
    {
      point: '/replies',
      fs: new OverlayFs({ root: repliesDir(characterId), readOnly: true, mountPoint: '/' })
    },
    { point: '/mind', fs: new ReadWriteFs({ root: characterMindDir(characterId) }) }
  ])
}

/**
 * 博士的沙箱:
 *  /characters  可写(每个角色的 persona.md 和 mind/memory.md)
 *  /mind        可写(博士自己的 memory.md)
 *  /chat        只读(过去每一次谈话的归档原文)
 * 信件在 data/mail 下,不在挂载范围内,博士读不到。
 */
export function createHakaseSandbox(): Sandbox {
  mkdirSync(charactersDir(), { recursive: true })
  mkdirSync(hakaseMindDir(), { recursive: true })
  mkdirSync(hakaseChatArchiveDir(), { recursive: true })
  return createBash([
    { point: '/characters', fs: new ReadWriteFs({ root: charactersDir() }) },
    { point: '/mind', fs: new ReadWriteFs({ root: hakaseMindDir() }) },
    {
      point: '/chat',
      fs: new OverlayFs({ root: hakaseChatArchiveDir(), readOnly: true, mountPoint: '/' })
    }
  ])
}
