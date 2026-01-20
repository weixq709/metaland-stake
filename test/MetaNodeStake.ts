import { expect, assert } from "chai";
import hre from "hardhat";
import path from 'path';
import fs from 'fs';
import type { HardhatEthersProvider, HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/types";
import MetaNodeStakeModule from "../ignition/modules/MetaNodeStake.js";
import MetaNodeModule from "../ignition/modules/MetaNode.js";
import type { MetaNodeToken, MetaNodeStake } from "../types/ethers-contracts";
import {getEventFromLogs } from '../utils'
import { LogDescription } from "ethers";

const { ethers, networkHelpers, ignition } = await hre.network.connect();

// 建议设置5s一个区块
const startBlock = 10
const endBlock = 20000
const rewardsPerBlock = 99

describe("Test Stake", function() {

    let metaNodeTokenAddress: string | null = null
    let metaNodeStakeAddress: string | null = null
    let deployer: HardhatEthersSigner
    let user1: HardhatEthersSigner
    let metaNodeStakeContract: MetaNodeStake
    let tokenImplementationAddress: string
    let metaNodeImplementaion: MetaNodeStake
    let tokenContract: MetaNodeToken


    before(async function() {
        [deployer, user1] = await ethers.getSigners();

        const { chainId, name: networkName } = await ethers.provider.getNetwork();
        console.log('当前网络: %s, ChainID: %s', networkName, chainId);

        // const deploymentPath = path.join(process.cwd(), "ignition", "deployments", `chain-${chainId}`, "deployed_addresses.json");
        // if (fs.existsSync(deploymentPath)) {
        //     const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
        //     metaNodeTokenAddress = deployment['MetaNodeStakeModule#MetaNodeToken'];
        //     tokenImplementationAddress = deployment['MetaNodeStakeModule#MetaNodeStake'];
        //     metaNodeStakeAddress = deployment['MetaNodeStakeModule#ERC1967Proxy'];
        // }
    })

    // 执行失败不再继续执行
    afterEach(function() {
        // if (this.currentTest?.state === 'failed') {
        //     console.error(this.currentTest.err)
        //     process.exit(1);
        // }
    })

    describe("Deploy", function() {

        it("Deploy MetaNode", async function() {
            console.log("[%s] Deploying MetaNode...", deployer.address);
            const { metaNode } = await ignition.deploy(MetaNodeModule, {
                defaultSender: deployer.address
            });
            tokenContract = metaNode as unknown as MetaNodeToken
            metaNodeTokenAddress = await tokenContract.getAddress();
            console.log('MetaNode contract deployed at: %s', metaNodeTokenAddress);

            // 转账
            let tx = await tokenContract.transfer(user1.address, 10000);
            await tx.wait();
        })

        it("Deploy MetaNodeStake", async function() {
            console.log("[%s] Deploying MetaNodeStake...", deployer.address);
            const metaNodeStakeModule = await ignition.deploy(MetaNodeStakeModule, {
                defaultSender: deployer.address,
                parameters: {
                    MetaNodeStakeModule: {
                        startBlock: startBlock,
                        endBlock: endBlock,
                        rewardsPerBlock: rewardsPerBlock
                    }
                }
            });
            metaNodeStakeAddress = await metaNodeStakeModule.metaNodeStake.getAddress();
            metaNodeImplementaion = metaNodeStakeModule.metaNodeImplementaion as unknown as MetaNodeStake;
            tokenImplementationAddress = await metaNodeImplementaion.getAddress();
            metaNodeStakeContract = await ethers.getContractAt('MetaNodeStake', metaNodeStakeAddress);
            console.log('MetaNodeStake contract deployed at: %s', metaNodeStakeAddress);

            // 给质押合约转账
            let tx = await tokenContract.transfer(metaNodeStakeAddress, 10000);
            await tx.wait();

            const defaultAdminRole = await metaNodeStakeContract.DEFAULT_ADMIN_ROLE();
            const upgradeRole = await metaNodeStakeContract.UPGRADE_ROLE();
            const adminRole = await metaNodeStakeContract.ADMIN_ROLE();


            let roleEvents = await metaNodeStakeContract.queryFilter(metaNodeStakeContract.filters.RoleGranted);
            const defaultAdminEvent = roleEvents.find(e => e.args[0] === defaultAdminRole);
            expect(defaultAdminEvent).not.undefined;
            expect(defaultAdminEvent!.args[1]).to.be.equal(deployer.address);

            const upgradeEvent = roleEvents.find(e => e.args[0] === upgradeRole);
            expect(upgradeEvent).not.undefined;
            expect(upgradeEvent!.args[1]).to.be.equal(deployer.address);

            const adminEvent = roleEvents.find(e => e.args[0] === adminRole);
            expect(adminEvent).not.undefined;
            expect(adminEvent!.args[1]).to.be.equal(deployer.address);

            // 判断是否触发SetMetaNode事件
            const events = await metaNodeStakeContract.queryFilter(metaNodeStakeContract.filters.SetMetaNode);
            // console.log(events)
            const setMetaNodeEvent = events.find(e => e.eventName === metaNodeStakeContract.filters.SetMetaNode.name);
            expect(setMetaNodeEvent).not.undefined;
            expect(setMetaNodeEvent!.eventName).to.be.equal(metaNodeStakeContract.filters.SetMetaNode.name);
        })

        it("Check setters", async function() {
            // ====================== SetMetaNode ======================
            await metaNodeStakeContract.connect(deployer).setMetaNode(metaNodeTokenAddress!);
            await expect(metaNodeStakeContract.connect(deployer).setMetaNode(metaNodeTokenAddress!)).to.be.emit(metaNodeStakeContract, 'SetMetaNode').withArgs(metaNodeTokenAddress);
            // role check
            await expect(metaNodeStakeContract.connect(user1).setMetaNode(metaNodeTokenAddress!)).to.be.rejected;

            // ====================== StartBlock ======================
            // startBlock > endBlock
            await expect(metaNodeStakeContract.connect(deployer).setStartBlock(endBlock + 1)).to.be.rejected;
            // normal value
            const newStartBlock = startBlock + 1;
            await metaNodeStakeContract.connect(deployer).setStartBlock(newStartBlock);
            expect(await metaNodeStakeContract.startBlock()).to.be.equal(newStartBlock);
            // recover, SetStartBlock Event
            await expect(metaNodeStakeContract.connect(deployer).setStartBlock(startBlock)).to.be.emit(metaNodeStakeContract, 'SetStartBlock').withArgs(startBlock);
            // role check
            await expect(metaNodeStakeContract.connect(user1).setStartBlock(startBlock)).to.be.rejected;

            // ====================== EndBlock ======================
            await expect(metaNodeStakeContract.connect(deployer).setEndBlock(startBlock - 1)).to.be.rejected;
            await metaNodeStakeContract.connect(deployer).setEndBlock(endBlock + 1);
            expect(await metaNodeStakeContract.connect(deployer).endBlock()).to.be.equal(endBlock + 1);
            // SetEndBlock Event
            await expect(metaNodeStakeContract.connect(deployer).setEndBlock(endBlock)).to.be.emit(metaNodeStakeContract, 'SetEndBlock').withArgs(endBlock);
            // role check
            await expect(metaNodeStakeContract.connect(user1).setStartBlock(endBlock)).to.be.rejected;

            // ====================== MetaNodePerBlock ======================
            await expect(metaNodeStakeContract.connect(deployer).setMetaNodePerBlock(0)).to.be.rejected;
            await metaNodeStakeContract.connect(deployer).setMetaNodePerBlock(rewardsPerBlock);
            expect(await metaNodeStakeContract.MetaNodePerBlock()).to.be.equal(rewardsPerBlock);
            // event
            await expect(metaNodeStakeContract.connect(deployer).setMetaNodePerBlock(rewardsPerBlock)).to.be.emit(metaNodeStakeContract, 'SetMetaNodePerBlock').withArgs(rewardsPerBlock);
            // role
            await expect(metaNodeStakeContract.connect(user1).setMetaNodePerBlock(rewardsPerBlock)).to.be.rejected;

        })

        it("Upgrad contract", async function() {
            // 重新部署MetaNodeStake实现合约（新版本）
            console.log('[%s] Deploying the upgraded MetaNodeStake implementation...', deployer.address);
            const stakeFactory = await ethers.getContractFactory('MetaNodeStake');
            let upgradedStakeImpl = await stakeFactory.connect(deployer).deploy();
            await upgradedStakeImpl.waitForDeployment();
            const upgradedImplAddress = await upgradedStakeImpl.getAddress();

            // 检查地址是否不同
            expect(upgradedImplAddress).to.not.equals(tokenImplementationAddress);

            // 对于 UUPS 模式，使用 upgradeToAndCall 函数进行升级
            // 注意：只有拥有 UPGRADE_ROLE 的账户才能调用升级函数
            // 第二个参数是空的 bytes，表示不调用任何函数
            console.log('Calling upgradeToAndCall...');
            let tx = await metaNodeStakeContract.connect(deployer).upgradeToAndCall(upgradedImplAddress, "0x");
            const receipt = await tx.wait();

            const event = getEventFromLogs(metaNodeStakeContract.interface, receipt, "Upgraded");
            expect(event).not.null;
            console.log('The contract has been upgraded, new address: %s', upgradedImplAddress);
        })

        it("Invalid parameters during initialization", async function() {
            const tokenContract = await ethers.deployContract('MetaNodeStake');
            await tokenContract.waitForDeployment();
            const tokenAddress = await tokenContract.getAddress();

            const metaNodeStakeContract = await ethers.deployContract('MetaNodeStake');
            await metaNodeStakeContract.waitForDeployment();
            const stakeImplAddress = await metaNodeStakeContract.getAddress();

            // 部署 ERC1967Proxy
            const proxyFactory = await ethers.getContractFactory('ERC1967Proxy');
            let proxy = await proxyFactory.connect(deployer).deploy(stakeImplAddress, "0x");
            await proxy.waitForDeployment();
            const stakeProxyAddress = await proxy.getAddress();

            const stakeProxy = await ethers.getContractAt("MetaNodeStake", stakeProxyAddress);
            // startBlock > endBlock
            expect(stakeProxy.initialize(tokenAddress, 100, 10, 99)).to.be.rejected;
            // MetaNodePerBlock == 0
            expect(stakeProxy.initialize(tokenAddress, 0, 100, 0)).to.be.rejected;
        })
    })

    describe("Create Pool", function() {

        it("Test depositETH before create", async function() {
            expect(metaNodeStakeContract.connect(user1).depositETH({value: ethers.parseEther("1.0")})).to.rejected;
        })
        
        it("Create ETH pool", async function() {
            // 传入非0地址
            await expect(metaNodeStakeContract.addPool(metaNodeStakeAddress!, 10, 20, 50, false)).to.be.rejected;
            // unstakeLockedBlocks=0
            await expect(metaNodeStakeContract.addPool(metaNodeStakeAddress!, 10, 20, 0, false)).to.be.rejected;
            // role check
            await expect(metaNodeStakeContract.connect(user1).addPool(ethers.ZeroAddress, 10, 20, 0, false)).to.be.rejected;

            let currentBlockNumber = await ethers.provider.getBlockNumber();
            try {
                // 临时修改endBlock
                await metaNodeStakeContract.connect(deployer).setEndBlock(currentBlockNumber - 1);
                // check: block.number < endBlock
                await expect(metaNodeStakeContract.addPool(metaNodeTokenAddress!, 10, 20, 0, false)).to.be.rejected;
            } finally {
                // recover
                await metaNodeStakeContract.connect(deployer).setEndBlock(endBlock);
            }

            try {
                currentBlockNumber = await ethers.provider.getBlockNumber();
                // 临时修改startBlock, 使用block.nubmer > startBlock
                await metaNodeStakeContract.connect(deployer).setStartBlock(currentBlockNumber - 1);

                // ETH pool
                let tx = await metaNodeStakeContract.addPool(ethers.ZeroAddress, 10, 20, 50, true);
                let receipt = await tx.wait();
                // console.log('pool events', receipt?.logs)
                // 判断是否触发UpdatePool事件
                // const updatePoolEvent = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.UpdatePool.name);
                // expect(updatePoolEvent?.name).to.be.equal(metaNodeStakeContract.filters.UpdatePool.name);

                // 判断是否触发AddPool事件
                const addPoolEvent = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.AddPool.name);
                expect(addPoolEvent?.name).to.be.equal(metaNodeStakeContract.filters.AddPool.name);

                // pool added to pools
                // 再次获取当前区块, 区块仍可能在执行方法时改变
                currentBlockNumber = await ethers.provider.getBlockNumber();
                const pool = await metaNodeStakeContract.pool(0);

                // lastRewardBlock == currentBlockNumber
                expect(pool.lastRewardBlock).to.be.equal(currentBlockNumber);
            } finally {
                // 恢复为初始区块
                await metaNodeStakeContract.connect(deployer).setStartBlock(startBlock);
            }
        })

        it("Create ERC20 pool", async function() {
            // startBlock > block.nubmer
            try {
                let currentBlockNumber = await ethers.provider.getBlockNumber();
                const newStartBlock = currentBlockNumber + 100;
                await metaNodeStakeContract.connect(deployer).setStartBlock(newStartBlock);

                // MetaNode Token pool
                let tx = await metaNodeStakeContract.addPool(metaNodeTokenAddress!, 10, 20, 50, false);
                await tx.wait();

                // 重新获取当前区块
                currentBlockNumber = await ethers.provider.getBlockNumber();
                const pool = await metaNodeStakeContract.pool(1);

                // lastRewardBlock == startBlock
                expect(pool.lastRewardBlock).to.be.equal(newStartBlock);
            } finally {
                // 恢复
                await metaNodeStakeContract.connect(deployer).setStartBlock(startBlock);
            }
        })

        it("Update pool", async function() {
            // ========= updatePool(uint256,uint256,uint256) =========
            // invalid pid
            await expect(metaNodeStakeContract["updatePool(uint256,uint256,uint256)"](999, 0, 100)).to.be.rejected;
            // role check
            await expect(metaNodeStakeContract.connect(user1)["updatePool(uint256,uint256,uint256)"](0, 5, 66)).to.be.rejected;
            // normal
            // event
            const pid = 0;
            const minDepositAmount = 5;
            const unstakeLockedBlocks = 66;
            await expect(metaNodeStakeContract["updatePool(uint256,uint256,uint256)"](pid, minDepositAmount, unstakeLockedBlocks)).to.be
            .emit(metaNodeStakeContract, metaNodeStakeContract.filters.UpdatePoolInfo.name)
            .withArgs(pid, minDepositAmount, unstakeLockedBlocks);
            // check pool value
            const pool = await metaNodeStakeContract.pool(pid);
            expect(pool.minDepositAmount).to.be.equal(minDepositAmount);
            expect(pool.unstakeLockedBlocks).to.be.equal(unstakeLockedBlocks);
        })

        it("Set pool weight(ETH)", async function() {
            // invalid pid 
            await expect(metaNodeStakeContract.setPoolWeight(999, 20, false)).to.be.rejected;
            // role check
            await expect(metaNodeStakeContract.connect(user1).setPoolWeight(999, 20, false)).to.be.rejected;
            // invalid weight
            await expect(metaNodeStakeContract.setPoolWeight(0, 0, false)).to.be.rejected;
            // TODO 调用updatePools

            // normal
            const pid = 0;
            const poolWeight = 22;
            let tx = await metaNodeStakeContract.setPoolWeight(pid, poolWeight, false);
            let receipt = await tx.wait();

            // event
            const event = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.SetPoolWeight.name);
            expect(event).not.null;
            const [targetPid, targetPoolWeight] = event!.args;
            expect(targetPid).to.be.equal(pid);
            expect(targetPoolWeight).to.be.equal(poolWeight);

            const pool = await metaNodeStakeContract.pool(pid);
            expect(pool.poolWeight).to.be.equal(poolWeight);
        })
    })

    describe("Getters", function() {

        it("Get pool length", async function() {
            const len = await metaNodeStakeContract.poolLength();
            expect(len).to.be.greaterThan(0);
        })

        it("Get multiplier", async function() {
            // from > to
            await expect(metaNodeStakeContract.getMultiplier(100, 10)).to.be.rejected;

            // _from < startBlock, from = startBlock
            let to = 200;
            let from = startBlock - 1;
            expect(await metaNodeStakeContract.getMultiplier(from, to)).to.be.equal((to - startBlock) * rewardsPerBlock);

            // _to > endBlock, to = endBlock
            from = startBlock + 10;
            to = endBlock + 10;
            expect(await metaNodeStakeContract.getMultiplier(from, to)).to.be.equal((endBlock - from) * rewardsPerBlock);
        })
    })

    describe("Test deposit", function() {

        it("Deposit ETH", async function() {
            const pool = await metaNodeStakeContract.pool(0);
            const minDepositAmount = pool.minDepositAmount;

            // msg.value < minDepositAmount
            expect(metaNodeStakeContract.connect(user1).depositETH({value: minDepositAmount - 1n})).to.rejected;
            // normal
            let amount = 200n;
            let tx = await metaNodeStakeContract.connect(user1).depositETH({value: amount});
            let receipt = await tx.wait();
            const event = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.Deposit.name);
            expect(event).not.null;
            const [sender, pid, targetAmount] = event!.args;
            expect(sender).to.be.equal(user1.address);
            expect(pid).to.be.equal(0);
            expect(targetAmount).to.be.equal(amount);

            // 尝试多次质押
            amount = 300n;
            await networkHelpers.mine(5);
            tx = await metaNodeStakeContract.connect(user1).depositETH({value: amount});
            await tx.wait();

            amount = 500n;
            await networkHelpers.mine(10);
            tx = await metaNodeStakeContract.connect(user1).depositETH({value: amount});
            await tx.wait();
        })

        it("First deposit ERC20", async function() {
            // 使用新的资金池，前面测试的资金池需要等待block.number > pool.lastRewardBlock
            let tx = await metaNodeStakeContract.addPool(metaNodeTokenAddress!, 30, 10, 5, false);
            await tx.wait();
            const pid = 2;

            // invalid pid
            await expect(metaNodeStakeContract.connect(user1).deposit(99, 99)).to.be.rejected;
            // ETH
            await expect(metaNodeStakeContract.connect(user1).deposit(0, 99)).to.be.rejected;
            let pool = await metaNodeStakeContract.pool(pid);
            await expect(metaNodeStakeContract.connect(user1).deposit(pid, pool.minDepositAmount - 1n)).to.be.rejected;

            // 获取合约余额
            // const contractBalance = await tokenContract.balanceOf(metaNodeStakeAddress!);
            // // amount=0只会触发Deposit事件 不会转账
            // let tx = await metaNodeStakeContract.connect(user1).deposit(1, 0);
            // let recepit = await tx.wait();
            // let eventLog = getEventFromLogs(metaNodeStakeContract.interface, recepit, metaNodeStakeContract.filters.Deposit.name);
            // expect(eventLog?.name).to.be.equal(metaNodeStakeContract.filters.Deposit.name);
            // // 合约余额不变
            // expect(await tokenContract.balanceOf(metaNodeTokenAddress!)).to.be.equal(contractBalance);

            // 首次质押
            let currentBlockNumber = await ethers.provider.getBlockNumber();
            // console.log('lastRewardBlock: %d, blockNubmer: %d', pool.lastRewardBlock, currentBlockNumber);
            const blockCount = Number(pool.lastRewardBlock) - currentBlockNumber + 1;
            if (blockCount > 0) {
                // lastRewardBlock > blockNumber
                console.log("Waiting block (%s)...", blockCount);
                await networkHelpers.mine(blockCount);
            }
    
            const userDepositAmount = 100n;
            // ERC20授权
            tx = await tokenContract.connect(user1).approve(metaNodeStakeAddress!, userDepositAmount);
            await tx.wait();

            currentBlockNumber = await ethers.provider.getBlockNumber();
            const totalPoolWeight = Number(await metaNodeStakeContract.totalPoolWeight());
            const metaNodePerBlock = await metaNodeStakeContract.MetaNodePerBlock();
            console.log('blockNumber: %d, metaNodePerBlock: %d, totalPoolWeight: %d', currentBlockNumber, metaNodePerBlock, totalPoolWeight);
            // TODO: 为什么执行deposit方法时block.number=currentBlockNumber + 1
            const expectTotalMetaNode = Math.floor(getMultiplier(Number(pool.lastRewardBlock), currentBlockNumber + 1) * Number(pool.poolWeight) / totalPoolWeight);
            console.table([{
                stTokenAddress: pool.stTokenAddress,
                poolWeight: pool.poolWeight,
                lastRewardBlock: pool.lastRewardBlock,
                accMetaNodePerST: pool.accMetaNodePerST,
                stTokenAmount: pool.stTokenAmount,
                minDepositAmount: pool.minDepositAmount,
                unstakeLockedBlocks: pool.unstakeLockedBlocks
            }])
            const balance = await tokenContract.balanceOf(metaNodeStakeAddress!);
            tx = await metaNodeStakeContract.connect(user1).deposit(pid, userDepositAmount);
            let recepit = await tx.wait();

            // 合约余额是否等于转入余额
            expect(await tokenContract.balanceOf(metaNodeStakeAddress!)).to.be.equal(balance + userDepositAmount);

            const user = await metaNodeStakeContract.user(pid, user1.address);
            pool = await metaNodeStakeContract.pool(pid);
            // 校验用户质押金额是否与存入一致
            expect(user.stAmount).to.be.equal(userDepositAmount);
            
            // 资金池的质押金额=当前用户转入金额
            expect(pool.stTokenAmount).to.be.equal(userDepositAmount);

            // 校验当前资金池每个区块高度应获得的奖励是否匹配
            expect(pool.accMetaNodePerST).to.be.equal(0);
            
            // 校验用户领取的奖励是否匹配
            expect(user.finishedMetaNode).to.be.equal(0);

            // 触发Deposit事件
            let eventLog = getEventFromLogs(metaNodeStakeContract.interface, recepit, metaNodeStakeContract.filters.Deposit.name);
            expect(eventLog).not.null;

            // 触发UpdatePool事件
            eventLog = getEventFromLogs(metaNodeStakeContract.interface, recepit, metaNodeStakeContract.filters.UpdatePool.name);
            expect(eventLog).not.null;
            const [ , lastRewardBlock, totalMetaNode] = eventLog!.args;
            // console.log('lastRewardBlock: ', lastRewardBlock);
            console.log('acutal: %d, expect: %d', totalMetaNode, expectTotalMetaNode);
            expect(totalMetaNode).to.be.equal(expectTotalMetaNode);            

        })

        it("Second deposit ERC20", async function() {
            // ============ pool.stTokenAmount > 0 ==============
            // 使block.number > pool.lastRewardBlock
            await networkHelpers.mine(1);

            const userDepositAmount = 20n;
            const pid = 2;
            // 授权
            let tx = await tokenContract.connect(user1).approve(metaNodeStakeAddress!, userDepositAmount);
            await tx.wait();

            // 计算期望值
            let pool = await metaNodeStakeContract.pool(pid);
            expect(pool.stTokenAmount).to.be.greaterThan(0);

            let currentBlockNumber = await ethers.provider.getBlockNumber();
            const totalPoolWeight = Number(await metaNodeStakeContract.totalPoolWeight());
            // 步骤一: totalMetaNode = (block.number - lastRewardBlock) * MetaNodePerBlock * poolWeight / totalPoolWeight
            let expectTotalMetaNode = Math.floor(getMultiplier(Number(pool.lastRewardBlock), currentBlockNumber + 1) * Number(pool.poolWeight) / totalPoolWeight);
            // 步骤二: 单位代币价值 accMetaNodePerST = totalMetaNode * 1 ether / pool.stTokenAmount
            // pool.accMetaNodePerST = pool.accMetaNodePerST + accMetaNodePerST
            const expectAccMetaNodePerST = pool.accMetaNodePerST + BigInt(expectTotalMetaNode) * 1_000_000_000_000_000_000n / pool.stTokenAmount;

            
            tx = await metaNodeStakeContract.connect(user1).deposit(pid, userDepositAmount);
            await tx.wait();

            pool = await metaNodeStakeContract.pool(pid);
            expect(pool.accMetaNodePerST).to.be.equal(expectAccMetaNodePerST);
        })

        it("Test pendingMetaNode", async function() {
            // inlivad pid
            await expect(metaNodeStakeContract.pendingMetaNode(99, user1.address)).to.be.rejected;
            await expect(metaNodeStakeContract.pendingMetaNode(2, user1.address)).to.be.fulfilled;
        })

        it("Test pendingMetaNodeByBlockNumber", async function() {
            // inlivad pid
            const currentBlockNumber = await ethers.provider.getBlockNumber();
            const pid = 2;
            const pool = await metaNodeStakeContract.pool(pid);
            const user = await metaNodeStakeContract.user(pid, user1.address);
            const totalPoolWeight = Number(await metaNodeStakeContract.totalPoolWeight());

            // currentBlockNumber <= pool.lastRewardBlock
            let expectPedingMetaNode = (user.stAmount * pool.accMetaNodePerST) / 1_000_000_000_000_000_000n - user.finishedMetaNode + user.pendingMetaNode;
            let pendingMetaNode = await metaNodeStakeContract.pendingMetaNodeByBlockNumber(pid, user1.address, currentBlockNumber - 1);
            expect(pendingMetaNode).to.be.equal(expectPedingMetaNode);

            // normal
            await networkHelpers.mine(1);
            const multiplier = getMultiplier(Number(pool.lastRewardBlock), currentBlockNumber);
            const metaNodeForPool = (multiplier * Number(pool.poolWeight)) / totalPoolWeight;
            const accMetaNodePerST = pool.accMetaNodePerST + (BigInt(metaNodeForPool) * 1_000_000_000_000_000_000n) / pool.stTokenAmount;
            expectPedingMetaNode = (user.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n - user.finishedMetaNode + user.pendingMetaNode;
            pendingMetaNode = await metaNodeStakeContract.pendingMetaNodeByBlockNumber(pid, user1.address, currentBlockNumber);
            expect(pendingMetaNode).to.be.equal(expectPedingMetaNode);
        })

        it("Test stakingBalance", async function() {
            const balance = await metaNodeStakeContract.stakingBalance(2, user1.address);
            expect(balance).to.be.greaterThan(0);
        })

    })

    describe("Unstake", function() {

        it("Pause withdraw", async function() {
            // invalid role
            expect(metaNodeStakeContract.connect(user1).pauseWithdraw()).to.be.rejected;
            // normal
            let tx = await metaNodeStakeContract.connect(deployer).pauseWithdraw();
            let receipt = await tx.wait();
            let eventLog = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.PauseWithdraw.name);
            expect(eventLog?.name).to.be.equal(metaNodeStakeContract.filters.PauseWithdraw.name);
            expect(await metaNodeStakeContract.withdrawPaused()).true;

            // pause again
            expect(metaNodeStakeContract.connect(deployer).pauseWithdraw()).to.be.rejected;
        })

        it("Request unstake when paused", async function() {
            expect(metaNodeStakeContract.connect(user1).unstake(2, 10)).to.be.rejected;
        })

        it("Withdraw when paused", async function() {
            expect(metaNodeStakeContract.connect(user1).withdraw(2)).to.be.rejected;
        })

        it("Unpause withdraw", async function() {
            // invalid role
            expect(metaNodeStakeContract.connect(user1).unpauseWithdraw()).to.be.rejected;
            // normal
            let tx = await metaNodeStakeContract.connect(deployer).unpauseWithdraw();
            let receipt = await tx.wait();
            let eventLog = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.UnpauseWithdraw.name);
            expect(eventLog?.name).to.be.equal(metaNodeStakeContract.filters.UnpauseWithdraw.name);
            expect(await metaNodeStakeContract.withdrawPaused()).false;

            // pause again
            expect(metaNodeStakeContract.connect(deployer).unpauseWithdraw()).to.be.rejected;
        })

        it("Request unstake", async function() {
            // invalid amount
            expect(metaNodeStakeContract.connect(user1).unstake(2, 999999)).to.be.rejected;
            // invalid pid
            expect(metaNodeStakeContract.connect(user1).unstake(99, 10)).to.be.rejected;

            // ensure: block.number > pool.lastRewardBlock
            // await networkHelpers.mine(1);
            let currentBlockNumber = await ethers.provider.getBlockNumber();
            const pid = 2;
            let userAmount = 0n;
            let pool = await metaNodeStakeContract.pool(pid);
            let user = await metaNodeStakeContract.user(pid, user1.address);
            let accMetaNodePerST = pool.accMetaNodePerST;

            // 重新计算accMetaNodePerST
            let totalPoolWeight = Number(await metaNodeStakeContract.totalPoolWeight());
            let totalMetaNode = Math.floor(getMultiplier(Number(pool.lastRewardBlock), currentBlockNumber + 1) * Number(pool.poolWeight) / totalPoolWeight);
            accMetaNodePerST = pool.accMetaNodePerST + BigInt(totalMetaNode) * 1_000_000_000_000_000_000n / pool.stTokenAmount;


            let pendingMetaNode = (user.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n - user.finishedMetaNode;
            // _amount==0
            let tx = await metaNodeStakeContract.connect(user1).unstake(pid, userAmount);
            let receipt = await tx.wait();
            let eventLog = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.RequestUnstake.name);
            expect(eventLog).not.null;
            let [sender, poolId, amount] = eventLog!.args;
            expect(sender).to.be.equal(user1.address);
            expect(poolId).to.be.equal(pid);
            expect(amount).to.be.equal(userAmount);
            let updatePool = await metaNodeStakeContract.pool(pid);
            let updateUser = await metaNodeStakeContract.user(pid, user1.address);
            expect(updatePool.stTokenAmount).to.be.equal(pool.stTokenAmount - userAmount);
            expect(updateUser.finishedMetaNode).to.be.equal((user.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n);
            expect(updateUser.pendingMetaNode).to.be.equal(user.pendingMetaNode + pendingMetaNode);

            // =============== amount > 0 ==================
            userAmount = 100n;
            await networkHelpers.mine(1);
            currentBlockNumber = await ethers.provider.getBlockNumber();
            pool = await metaNodeStakeContract.pool(pid);
            user = await metaNodeStakeContract.user(pid, user1.address);
            accMetaNodePerST = pool.accMetaNodePerST;

            // 重新计算accMetaNodePerST
            totalPoolWeight = Number(await metaNodeStakeContract.totalPoolWeight());
            totalMetaNode = Math.floor(getMultiplier(Number(pool.lastRewardBlock), currentBlockNumber + 1) * Number(pool.poolWeight) / totalPoolWeight);
            accMetaNodePerST = pool.accMetaNodePerST + BigInt(totalMetaNode) * 1_000_000_000_000_000_000n / pool.stTokenAmount;

            pendingMetaNode = (user.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n - user.finishedMetaNode;
            tx = await metaNodeStakeContract.connect(user1).unstake(pid, userAmount);
            receipt = await tx.wait();
            eventLog = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.RequestUnstake.name);
            // 触发事件
            expect(eventLog).not.null;
            // 事件参数
            [sender, poolId, amount] = eventLog!.args;
            expect(sender).to.be.equal(user1.address);
            expect(poolId).to.be.equal(pid);
            expect(amount).to.be.equal(userAmount);

            // 内置变量更新是否正确
            updatePool = await metaNodeStakeContract.pool(pid);
            updateUser = await metaNodeStakeContract.user(pid, user1.address);
            expect(updateUser.stAmount).to.be.equal(user.stAmount - userAmount);
            expect(updatePool.stTokenAmount).to.be.equal(pool.stTokenAmount - userAmount);
            expect(updateUser.finishedMetaNode).to.be.equal((updateUser.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n);
            expect(updateUser.pendingMetaNode).to.be.equal(user.pendingMetaNode + pendingMetaNode);
        })

        it("Withdraw ETH", async function() {
            // invalid pid
            expect(metaNodeStakeContract.connect(user1).withdraw(999)).to.be.rejected;

            const pid = 0;
            // ETH，没有解质押，先解质押(多次)
            let tx = await metaNodeStakeContract.connect(user1).unstake(pid, 200);
            await tx.wait();

            tx = await metaNodeStakeContract.connect(user1).unstake(pid, 300);
            await tx.wait();

            tx = await metaNodeStakeContract.connect(user1).unstake(pid, 500);
            await tx.wait();

            let balance = await ethers.provider.getBalance(user1.address);
            let [requestAmount, pendingAmount] = await metaNodeStakeContract.connect(user1).withdrawAmount(pid, user1.address);
            tx = await metaNodeStakeContract.connect(user1).withdraw(pid);
            let receipt = await tx.wait();
            let event = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.Withdraw.name);
            expect(event?.name).to.be.equal(metaNodeStakeContract.filters.Withdraw.name);
            let [sender, poolId, amount, blockNumber] = event!.args;
            expect(sender).to.be.equal(user1.address);
            expect(poolId).to.be.equal(pid);
            expect(amount).to.be.equal(pendingAmount);
            // 验证余额
            // expect(await ethers.provider.getBalance(user1.address)).to.be.equal(balance + amount);

        })

        it("Withdraw ERC20", async function() {
            const pid = 2;
            const balance = await tokenContract.balanceOf(user1.address);
            // 推进一个区块以解锁部分资产
            await networkHelpers.mine(1);
            let [requestAmount, pendingAmount] = await metaNodeStakeContract.withdrawAmount(pid, user1.address);
            let tx = await metaNodeStakeContract.connect(user1).withdraw(pid);
            let receipt = await tx.wait();
            let event = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.Withdraw.name);
            expect(event?.name).to.be.equal(metaNodeStakeContract.filters.Withdraw.name);
            let [sender, poolId, amount] = event!.args;
            expect(sender).to.be.equal(user1.address);
            expect(poolId).to.be.equal(pid);
            expect(amount).to.be.equal(pendingAmount);
            // 验证余额
            expect(await tokenContract.balanceOf(user1.address)).to.be.equal(balance + amount);
        })

        it("Pause claim", async function() {
            // invalid role
            expect(metaNodeStakeContract.connect(user1).pauseClaim()).to.be.rejected;

            let tx = await metaNodeStakeContract.connect(deployer).pauseClaim();
            const recepit = await tx.wait();
            const event = getEventFromLogs(metaNodeStakeContract.interface, recepit, metaNodeStakeContract.filters.PauseClaim.name);
            expect(event?.name).to.be.equal(metaNodeStakeContract.filters.PauseClaim.name);
            expect(await metaNodeStakeContract.claimPaused()).true;

            // pause again
            expect(metaNodeStakeContract.connect(deployer).pauseClaim()).to.be.rejected;
        })

        it("Claim when paused", async function() {
            expect(metaNodeStakeContract.connect(user1).claim(2)).to.be.rejected;
        })

        it("Unpause claim", async function() {
            // invalid role
            expect(metaNodeStakeContract.connect(user1).unpauseClaim()).to.be.rejected;

            let tx = await metaNodeStakeContract.connect(deployer).unpauseClaim();
            const recepit = await tx.wait();
            const event = getEventFromLogs(metaNodeStakeContract.interface, recepit, metaNodeStakeContract.filters.UnpauseClaim.name);
            expect(event?.name).to.be.equal(metaNodeStakeContract.filters.UnpauseClaim.name);
            expect(await metaNodeStakeContract.claimPaused()).false;

            // pause again
            expect(metaNodeStakeContract.connect(deployer).unpauseClaim()).to.be.rejected;
        })

        it("Test claim", async function() {
            // invalid pid
            expect(metaNodeStakeContract.connect(user1).claim(999)).to.be.rejected;

            const pid = 2;
            let pool = await metaNodeStakeContract.pool(pid);
            let user = await metaNodeStakeContract.user(pid, user1.address);
            // ensure: block.number > pool.lastRewardBlocks
            await networkHelpers.mine(1);

            let currentBlockNumber = await ethers.provider.getBlockNumber();
            let balance = await tokenContract.balanceOf(user1.address);
            let totalPoolWeight = Number(await metaNodeStakeContract.totalPoolWeight());

            let totalMetaNode = Math.floor(getMultiplier(Number(pool.lastRewardBlock), currentBlockNumber + 1) * Number(pool.poolWeight) / totalPoolWeight);
            let accMetaNodePerST = pool.accMetaNodePerST + BigInt(totalMetaNode) * 1_000_000_000_000_000_000n / pool.stTokenAmount;
            let expectedPendingMetaNode = (user.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n - user.finishedMetaNode + user.pendingMetaNode;
            let expectedFinishedMetaNode = (user.stAmount * accMetaNodePerST) / 1_000_000_000_000_000_000n;

            console.log('==== blockNumber: %d, totalWeight: %d', currentBlockNumber, totalPoolWeight);
            console.table([{
                stAmount: user.stAmount,
                finishedMetaNode: user.finishedMetaNode,
                pendingMetaNode: user.pendingMetaNode
            }]);
            console.table([{
                stTokenAddress: pool.stTokenAddress,
                poolWeight: pool.poolWeight,
                lastRewardBlock: pool.lastRewardBlock,
                accMetaNodePerST: pool.accMetaNodePerST,
                stTokenAmount: pool.stTokenAmount,
                minDepositAmount: pool.minDepositAmount,
                unstakeLockedBlocks: pool.unstakeLockedBlocks
            }])
            expect(expectedPendingMetaNode).to.be.greaterThan(0);
    
            let tx = await metaNodeStakeContract.connect(user1).claim(pid);
            let receipt = await tx.wait();
            let event = getEventFromLogs(metaNodeStakeContract.interface, receipt, metaNodeStakeContract.filters.Claim.name);
            expect(event?.name).to.be.equal(metaNodeStakeContract.filters.Claim.name);
            let [sender, poolId, pendingMetaNode] = event!.args;
            expect(sender).to.be.equal(user1.address);
            expect(poolId).to.be.equal(pid);
            expect(pendingMetaNode).to.be.equal(expectedPendingMetaNode);

            const updateUser = await metaNodeStakeContract.user(pid, user1.address);
            expect(updateUser.pendingMetaNode).to.be.equal(0);
            expect(updateUser.finishedMetaNode).to.be.equal(expectedFinishedMetaNode);

            // 验证奖励代币
            expect(await tokenContract.balanceOf(user1.address)).to.be.equal(balance + pendingMetaNode);
        })
    })
})

function getMultiplier(from: number, to: number) : number {
    if (from < startBlock) {
        from = startBlock;
    }
    if (to > endBlock) {
        to = endBlock;
    }
    return (to - from) * rewardsPerBlock;
}