// Names put to wallets by their owners or by public record (Dec 28, 2026; Jesus: "If it's team it should be labeled and do
// enough research to understand if it is"). Only a wallet somebody has said something about in public is here; what the
// chain itself says (who owns a subnet, who may act for a wallet, a public profile) is read in sources-subnet-facts.ts and
// sources-whales.ts and needs no list. Pure.
import type { Who } from "./whales.ts";

export const KNOWN: Readonly<Record<string, Who>> = {
  // its own profile on the chain
  "5EBuUXD6eXSSWVaT1NqaUQoAACUkAmEogzAfPQvDXTEQZ8Ff": { kind: "foundation", name: "Opentensor Foundation", of: null },
  // its own profile on the chain, and the bridge's public record
  "5HiveMEoWPmQmBAb8v63bKPcFhgTGCmST1TVZNvPHSTKFLCv": { kind: "bridge", name: "Tao Bridge", of: null },
  // the account of a contract on Bittensor's EVM (checked: its hash is this address); who runs it is not known
  "5DFJq8rizwbjpYFDLp5kEnsYyj8gAWj423nEmEDuKh66ZCy5": { kind: "contract", name: null, of: null },
  // engy's biggest wallet (Jesus, Dec 28, 2026: "Number one engy whale that's locked is algod (striker) he is working with
  // the subnet"). Still a whale: he works with the team, and his tokens are not counted as the team's.
  "5GZJzCoZ6PcWjDtGp6gKSh7rHgpMxWgd6vHMq8rUq6eKSsBs": { kind: "whale", name: "Algod (Striker)", of: null, works: 53 },
};

/**
 * The biggest wallets that got most of what they hold straight from the wallet that owns the subnet: that wallet's tokens
 * fell and these rose by the same amount within the same ten days (read back through 2026 on Dec 28, 2026). Nobody has
 * confirmed whose they are, so they are called "Likely", and they still count as wallets that could sell.
 */
export const LIKELY_TEAM: Readonly<Record<string, number>> = {
  "5GG1pRKrVYv4EWwRyjmypkn82Rsg9Pt1gwo2QoQHUEP2mKvd": 25, // 746,000 tokens in one go
  "5Fjgq8fDXEwZKGsfT4sxyyPKXQRKnFHkFcXJpLGCCDqfGsu1": 61, // 631,000, four fifths of what it holds
  "5HgdaLjysHLQZvdUzcSUX9eErAhA5batJKPk2JVJKwoPK5pJ": 121, // 435,000, two thirds of what it holds
};

/** Wallets that public Bittensor explorers list as an exchange's (Dec 28, 2026). Shown as "Exchange", without a name. */
export const EXCHANGE_WALLETS: readonly string[] = [
  "5C5FQQSfuxgJc5sHjjAL9RKAzR98qqCV2YN5xAm2wVf1ctGR",
  "5C993Q8tAcjWYwXxxq7WZ3Up6WjkCkVifVMSK35UuG4s15ju",
  "5C9CxW9355u1sqy6Np85FfGssJAdyA8cAsjjV9YP8aaLvjEY",
  "5CNChyk2fnVgVSZDLAVVFb4QBTMGm6WfuQvseBG6hj8xWzKP",
  "5CQLSqQgHp57YMCkMc1PivjPcTUcneA4Cow4gawynA2MtwBp",
  "5CVSCaCXDRydd3Mkdbu2tHLNYxmNTSpy9yRixa1TRGvgRFS8",
  "5CdY3jY6HRPY3BYigJ1Ae5c6kQrht5Br8rpU3MQaq63BHBas",
  "5ChHTBkaE1VgK5NX59uHuZoK8VQShojKBB1sGfXaZQpxVDCi",
  "5Cpg8kw41wfBhs6L3weZhAPq5f2648yyqRUGXt2ePFU2WRdg",
  "5CrmVKApX6sJybZaL1geHfzvHWeCpbavqrrXgYLCQmhehX2q",
  "5CrzwkAuWG2QfuMUZ6aVB1mmHdBYQNvPJ8QdXmBP6QLw5Rxs",
  "5D2ytpjwDXqR1dkXVjuNj4fxPfS9CJuTNEzDfQQ19YsR75Uf",
  "5DAqRxdSLMj2z96SrJhFiPcB3BWQeyuh9pCSvaLfvbQktc54",
  "5DDBbpDnrPxG1zn9dr931FCenHwsqoDMRsxHHUKpTKym9bHc",
  "5DF933pRe3giG2UXsUvMS8497hcoRH6pzqzVjm158JPJ8rqF",
  "5DS1yePw25LtnLrEPcbPuoMMqcHjz3UyxTVTo1BzGsDtdVhP",
  "5DS3BcDqhkBpn8gD1Es8BAMTTXSs76gTKuUQxDNNeBQ6WjGe",
  "5DWnMHaB85VXeJFyuCW5KeTTNmnv5uFows7pKkkPgVn4wc6b",
  "5DZku2GTSHEfW5a7sbFHcUNpt2xnULdGCokitfxCoiyas47M",
  "5Dcqbt9Qf2mb8jGMXyZwFEw8yDvnjD5Je5gWLsFsTqtDsQZf",
  "5Ddk8m2GiPYqtPrC64v6aQ4FVaMk8pDb5Ju4bs1Tw4Jfumyh",
  "5DgEvDRtfPPD1bogdr8m12axJQRUdtrfhUDmEfjKhnGNF6Yx",
  "5Dhf6WgqrfhVyFCGqK4G5utro2jepscwryMhLHtpMfopxweC",
  "5DoJJaDvjZsEdBvGip3uQz8RHbT7tT7rkwGeZZ789DcoM29n",
  "5DptUuTvQ9twCiLNbSwJAN4nr1bRownF9vFpncT38zHoiMZe",
  "5DsqKdVuoz8i8uLHqe71EMbLtJ7mSY8NbRb7LHbtFC2V9xbP",
  "5DunDrFV6BPbzsgLZUtMQtCq7w9fcUEbM59BUwx5E7N9Bn5E",
  "5DxcqzHjknv1gUReoRVYg1R6XjGgPMRD1ww4koTQND7ZLJsP",
  "5E2DRjhMy8BQ1XRQsfjH2FSL9PwqVfBbkn2PL5ELSY6rFo3h",
  "5E2b2DcMd5W8MBhzTCFt63t2ZEN8RsRgL7oDd7BFYL9aMQux",
  "5EG4XyKYDccYH4YQJhGpA829kBihKPRJmnNK5qfsEw16Qout",
  "5EJMGn13311deMfe9pwZYd5bPkyMGs1ZmkmNtbpbv7wPcG9C",
  "5ELWnR5A7DUmmqHsYPA3iZMFu1BX3gceruEqFPtsmTkCqR7J",
  "5EUmUeV9qajp656kcjtyR5wPxXEg6B7NNccVqKeu3Pe8owJC",
  "5EbaW4PBAsxcFbiM52QBUWFHLbvD6mQeKYpAKDXp5FFVaRVe",
  "5Ed1ZsGaQLEs1uXcsdG8hTrDA4D5EeC5NX8vwSSmFemrCE2z",
  "5EfXUFMjjc78YKgDrEta3SQFDvwvV7PtPnV2MKBd35SqvhQJ",
  "5EfY9WzLjw7THTibna6eBBbtRK7pP1LZNve7XSnT5x46QDCi",
  "5EiXej3AwjKqb9mjQAf29JG5HJf9Dwtt8CjvDqA8biprWTiN",
  "5Epz8SQ69FuZRLyjCAicn8i71SdyEYaWR5rZ5a1i1bgoxGaQ",
  "5EqRxVcPpE3ecBvM8WnM9BYSnkiK3U3JppirRY2mqCXMmK5Q",
  "5Ev8DrRc9fTXzBDQtp3scvEySgQwp3AatgxsRrJnMGRYAfnX",
  "5F3Wz17EUQqVpyrk7m1yktXxuWgAFPk5KEYGU9KtXxLiXQ2T",
  "5FEA1FfUPwT3K4zTsYbQx5X1G9R2ZjYLyFv12xBQxW9QgoCL",
  "5FJ9RrP3gkiaWi2UTQjHp3wjeLF9goYPdgrjxyFkTKWHesR6",
  "5FNbhH8hrxTWjgp3gTUprfKHc2qkRifaHJ9V1QyrZjdNnn3r",
  "5FQnowXzdd7ZPYB8mukfJDzxcgzeRouqYfj7b7JrdAiE2Udt",
  "5FV99mBYw3tYrMTXXe52PDa69an1AE19aTrpnB4kzxW73yUj",
  "5FZiuxCBt8p6PFDisJ9ZEbBaKNVKy6TeemVJd1Z6jscsdjib",
  "5Fe5E7taPsb9VWztk9PHQ98Zd6a5EhCLL8gUcVfboujeDcVL",
  "5FhZc7iVZuKQmW28ixADoja9xus36BVEtYyzMuvEnL5MR59n",
  "5FqBL928choLPmeFz5UVAvonBD5k7K2mZSXVC9RkFzLxoy2s",
  "5FqqXKb9zonSNKbZhEuHYjCXnmPbX9tdzMCU2gx8gir8Z8a5",
  "5FsWP1GxpzT11xyFBojKpE75pzp54ESDA6BYbRMPJ2nsCZE5",
  "5G8dyvB2UPdgze361o4UtaFKdNpfaiHv1iy9WiwihgfWEVPz",
  "5GBnPzvPghS8AuCoo6bfnK7JUFHuyUhWSFD4woBNsKnPiEUi",
  "5GC2KeKMU5gfLvJuYwchE3Y6AMysfosoK7xNNN9WnDXRNqpT",
  "5GEQHK4XnfJAzqVJQ1twRiNdfTEBTPmCMcmmLpRY3qrJkMzJ",
  "5GHHbDPmpongnDacuySCUDkNt3MMkBbFGS7FCvmTj1if37bZ",
  "5GUkyA37dHnc1rEijDtvBe5yYNCpaNjaHGqB7DY9Kb2KgSj3",
  "5GVKorR78gqQCV6mrWMWX95hHG93ZaRAUShZVBNT768dvqv8",
  "5GYBL1LFfPUEXRfYSg93VtmDxCEcCDy5266ugDFnE1Td6HCx",
  "5GYLRjVVUz3GzcXWjrgYRp4FLaVBb2y5McUfkQNAKqT9d82a",
  "5GZ3U6VtVRSSo6RGgEBRFmrtbrJDBBLfic4aTBGR9ZjM1V9v",
  "5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ",
  "5Gdya6YauiJTxyeMFo5y9UABsEGQjJw4sjXtjeLxaoSEdSBV",
  "5GgeiyNgHu7dL961ZDFVpStm53VeqQVoSCZmM4Xt4T1p27ta",
  "5GhMqykLaSJNUFjDHdaKUEzKNig4nwWuKQJBAcMf6ZmRY4XZ",
  "5GhjixW4b6S8MxC4hb2W8xud3U4gw4rUGrqEjTgfSsa2pvPN",
  "5GjuFYHSYPwt4VG6JvEajzsmRUs1KYZcHP1BJ4avAp4SLd5P",
  "5GoMRsCG1mWGRSv4ooei6c9QFkNzDNWRSMTHPmimX4B7iQXW",
  "5Gorfuxev7QmgDzBK92YrVW2K5PEvfZRW49SQrKm3VXcAGi1",
  "5Gs1zPdtVKJ9dh1DdTRYrNPbxnkBmLCBPQ5FVMjn7mV1kUNA",
  "5H9brHhMA1km3Dp3YCx75oaimgxEYScxCfxbzQRZ3gHk9x3L",
  "5HAZamWxtVYNkukfc8cEWDrk64JLRncuG1rC7t4Pcm3BVVAt",
  "5HArhvHoLMHCXghK5iS635pV5t6JV1EY3tmgTwmPTbYHQNTq",
  "5HDzDKV6Cn4UQhZhp8XsKzfbr67YcZHrdptFPrKWCzMt5VGr",
  "5HLgf2ijfHXvdnRikBQhEouSLKi89tTU2N1eWhq62HN8r9j4",
  "5HRxyZ2T5zbNzo1jujjsidpikbiqnEfjgipWbBZjMJ4jvHrZ",
  "5HbDZ6ULuwZegAMSPaS2kaUfBLMDaht5t48RcDrQATSgGCAR",
  "5HbUBhvvCVsYYA1ghsHrVzSzARxhkF5yLFMctVgcENXjJ329",
  "5Hd2ze5ug8n1bo3UCAcQsf66VNjKqGos8u6apNfzcU86pg4N",
  "5HeWF2M4hHtsjeaKemfVUi427sM6caTGyqZo5XvCQLE8r7qc",
  "5HgxWMaJJsEGPzaV8AFdu9gPAwnsGWyfFBkHR83fm9d2i5Pf",
  "5HnhgYXb9pJcAWceju1a5aZttSPpeMqYDNqUbxntGyUNqGxR",
  "5Ho71YYpmq6VsxxYdfzAmiYRoQVT5VmPWojK46LUHdzad1Gh",
];
