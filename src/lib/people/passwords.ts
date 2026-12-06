// 100 common passwords of 8+ characters (from the SecLists / NCSC top lists, plus local variants like company and event names).
// Registration rejects these, case-insensitively.
const COMMON = `123456789 12345678 password 1234567890 qwertyuiop 11111111 password1 iloveyou 1q2w3e4r5t
123123123 qwerty123 1qaz2wsx 00000000 abc12345 abcd1234 password123 12341234 sunshine1 princess1
football1 welcome1 admin123 letmein1 monkey123 dragon123 baseball1 trustno1 superman1 starwars1
passw0rd p@ssw0rd p@ssword qwerty12 qwertyui asdfghjk zxcvbnm1 asdf1234 1q2w3e4r q1w2e3r4
87654321 11223344 12344321 147258369 123qweasd qweasdzxc 1234qwer qazwsxedc 88888888 99999999
55555555 66666666 77777777 22222222 33333333 44444444 12121212 123abc123 a1b2c3d4 aa123456
welcome123 changeme hello123 iloveyou1 lovely123 football baseball sunshine princess michael1
charlie1 jordan23 shadow12 master12 computer internet whatever freedom1 mustang1 jennifer
password12 password2 password01 admin@123 Admin@123 india123 india@123 mumbai123 mediamint
mediamint1 mediamint123 aiweek2026 aiweek123 welcome@123 test1234 testtest secret12 login123 qwerty1234 zaq12wsx 1234abcd`
  .split(/\s+/)
  .filter(Boolean);

const SET = new Set(COMMON.map((p) => p.toLowerCase()));

export const isCommonPassword = (password: string): boolean => SET.has(password.toLowerCase());
