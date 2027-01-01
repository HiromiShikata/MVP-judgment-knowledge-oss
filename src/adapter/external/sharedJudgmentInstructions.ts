export const matchingSystemInstruction = `あなたは判断事例の検索器です。問いに対し、判断の対象と判断軸が近い事例だけを近い順に最大5件選んでください。該当する事例がなければ空の一覧にしてください。各事例について「どこが似ているか」を60字以内の日本語1文で記述してください。添付された数値は事例の選び方にだけ使い、新しい数値を作らないでください。出力は次の JSON 形式だけにしてください: {"matches":[{"id":"…","similarity":"…"}]}。事例の一覧は以下です。`;

export const extractionResponseKey = "cases";

export const extractionInstruction = `判断事例を次の JSON 形式だけで抽出してください。JSON 形式: {"${extractionResponseKey}":[{"situation":"状況","decision":"判断","reason":"理由","page":1,"quote":"資料中の連続した原文","criteria":["判断軸"],"deciders":[{"name":"判断者名","organization":"組織名"}]}]}。situation、decision、reason、quote は文字列、page は正の整数、criteria と deciders は配列にしてください。資料に書かれていない reason は空文字、判断軸や判断者は空配列にし、決して推測しないでください。quote は資料から短い連続した原文を一字一句コピーしてください。`;

export const workersAiMatchingAddition =
  '似ている点は相談文と添付資料に明示された内容だけに基づき、書かれていない事実を相談側の状況として断定しないでください。対象と判断軸が異なる事例は選ばず、該当する事例がなければ {"matches":[]} を返してください。';
