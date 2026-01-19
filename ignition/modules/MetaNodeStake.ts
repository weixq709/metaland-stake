import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("MetaNodeStakeModule", (m) => {
    const metaNode = m.contract("MetaNodeToken");
    const metaNodeStake = m.contract("MetaNodeStake");

    const startBlock = m.getParameter('startBlock', 0);
    const endBlock = m.getParameter('endBlock');
    const rewardsPerBlock = m.getParameter('rewardsPerBlock');

    m.call(metaNodeStake, "initialize", [
        metaNode,
        startBlock,
        endBlock,
        rewardsPerBlock
    ]);
    return { metaNodeStake }
})