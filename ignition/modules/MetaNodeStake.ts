import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("MetaNodeStakeModule", (m) => {
    const metaNode = m.contract("MetaNodeToken");
    // 部署 MetaNodeStake 实现合约
    const metaNodeStakeImpl = m.contract("MetaNodeStake");

    // 获取参数
    const startBlock = m.getParameter('startBlock', 0);
    const endBlock = m.getParameter('endBlock');
    const rewardsPerBlock = m.getParameter('rewardsPerBlock');
    // 编码 initialize 函数调用
    const initData = m.encodeFunctionCall(metaNodeStakeImpl, "initialize", [
        metaNode,
        startBlock,
        endBlock,
        rewardsPerBlock
    ]);
    // 部署 ERC1967Proxy (UUPS 代理)
    const proxy = m.contract("ERC1967Proxy", [
        metaNodeStakeImpl,
        initData
    ]);
    return { metaNodeStake: proxy, metaNodeImplementaion: metaNodeStakeImpl};
})